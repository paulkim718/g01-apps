'use strict';
/**
 * np_widget.js (g01-apps) - the "nowplaying" widget of Cluster Themes (hud.js): the track CarPlay is playing,
 * as album art with a 10 px black edge fading to clear round it, the title and the artist each on its own black
 * rectangle, and a progress bar on its own. Everything else in the widget's box stays see-through.
 *
 * The track comes from BMW's MediaPlayer service, CarPlay's source (instance CarPlayMedia), field
 * currentItemMetadata: title, artist, album, duration, position and the cover file (a JPEG BMW saves on the head
 * unit) - VERIFIED on the G01 with the Media Probe (Dec 2 2026). shared/nowplaying.js (BMW HUBS, MIT) reads it;
 * shared/jpeg_decoder.js (jpeg-js) decodes the cover once a track.
 *
 * Widget fields: "art" (the cover's side, px; 100), "titleFont" ("np_title"), "artistFont" ("np_artist").
 */
const fs = require('fs');
const textRaster = require('./hud_text');
const { NowPlaying } = require('./nowplaying.js');
let decode = null;
try { decode = require('./jpeg_decoder.js'); } catch (e) { /* no cover then, a plain square */ }

const IFACES = [{ iface: 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer', instances: ['CarPlayMedia'] }];
const HALO = 10;          // px of black fading to clear round the cover
const RADIUS = 10;        // the cover's corners
const GAP_TITLE = 20, GAP_ARTIST = 62, GAP_BAR = 112;   // below the cover's bottom: the title, artist and bar tops
const PAD_X = 12, PAD_TOP = 5, PAD_BOTTOM = 3;          // round a line of text, its black rectangle

/** The track playing: one subscription, started on first use, shared by every widget of the app. */
class TrackSource {
    constructor(signals, log) { this.np = new NowPlaying(signals, log, IFACES); this.log = log; this.started = false; }
    start() {
        if (this.started) return;
        this.started = true;
        this.np.start().then(() => this.log.info('now playing: ' + JSON.stringify(this.np.status())),
            (e) => this.log.warn('now playing: ' + (e && e.message || e)));
    }
    stop() { if (this.started) this.np.stop(); this.started = false; }
    /** { title, artist, album, duration (ms), position (ms) | null, cover } or null */
    track() { return this.started ? this.np.track() : null; }
}

/** The cover file as side x side RGBA (area-averaged), or null; cache: { key, px } kept by the caller. */
function cover(file, side, cache) {
    if (!file || !decode) return null;
    let st;
    try { st = fs.statSync(String(file)); } catch (e) { return null; }
    const key = file + '|' + st.size + '|' + st.mtimeMs + '|' + side;
    if (cache.key === key) return cache.px;
    cache.key = key;
    cache.px = null;
    let img;
    try { img = decode(fs.readFileSync(String(file)), { formatAsRGBA: true, maxMemoryUsageInMB: 64 }); } catch (e) { return null; }
    // centre square, averaged down to side x side
    const s = Math.min(img.width, img.height), ox = (img.width - s) >> 1, oy = (img.height - s) >> 1;
    const out = Buffer.alloc(side * side * 4);
    for (let y = 0; y < side; y++) {
        const y0 = oy + Math.floor(y * s / side), y1 = Math.max(y0 + 1, oy + Math.floor((y + 1) * s / side));
        for (let x = 0; x < side; x++) {
            const x0 = ox + Math.floor(x * s / side), x1 = Math.max(x0 + 1, ox + Math.floor((x + 1) * s / side));
            let r = 0, g = 0, b = 0, n = 0;
            for (let yy = y0; yy < y1; yy++) {
                for (let xx = x0; xx < x1; xx++) {
                    const p = (yy * img.width + xx) * 4;
                    r += img.data[p]; g += img.data[p + 1]; b += img.data[p + 2]; n++;
                }
            }
            const q = (y * side + x) * 4;
            out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n; out[q + 3] = 255;
        }
    }
    cache.px = out;
    return out;
}

/** Distance outside a rounded rect (x, y, w, h, r) from a pixel's centre; <= 0 inside. */
function outside(px, py, x, y, w, h, r) {
    const cx = Math.max(x + r, Math.min(x + w - r, px)), cy = Math.max(y + r, Math.min(y + h - r, py));
    return Math.hypot(px - cx, py - cy) - r;
}

/** Over-paints colour c (r, g, b) at alpha a (0..1) onto pixel p of buf (straight alpha). */
function over(buf, p, c, a) {
    if (a <= 0) return;
    const da = buf[p + 3] / 255, oa = a + da * (1 - a);
    for (let k = 0; k < 3; k++) buf[p + k] = oa > 0 ? (c[k] * a + buf[p + k] * da * (1 - a)) / oa : 0;
    buf[p + 3] = Math.round(oa * 255);
}

function rect(buf, W, H, x, y, w, h, r, c) {
    for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(H, Math.ceil(y + h)); yy++) {
        for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(W, Math.ceil(x + w)); xx++) {
            const a = Math.max(0, Math.min(1, 0.5 - outside(xx + 0.5, yy + 0.5, x, y, w, h, r)));
            over(buf, (yy * W + xx) * 4, c, a);
        }
    }
}

/** The text shortened with "…" to fit maxW in font. */
function fit(s, font, maxW) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (textRaster.measure(s, font, 0) <= maxW) return s;
    while (s.length > 1 && textRaster.measure(s + '…', font, 0) > maxW) s = s.slice(0, -1);
    return s.replace(/\s+$/, '') + '…';
}

/** One line, centred at cx, top y, on its own black rectangle. */
function line(buf, W, H, s, font, cx, y, colour) {
    if (!s) return;
    const tw = Math.ceil(textRaster.measure(s, font, 0)), ch = textRaster.loadFont(font).metrics.cellHeight;
    rect(buf, W, H, cx - tw / 2 - PAD_X, y - PAD_TOP, tw + 2 * PAD_X, ch + PAD_TOP + PAD_BOTTOM, 7, [0, 0, 0]);
    const m = textRaster.mask(tw, ch, s, { font });
    const x0 = Math.round(cx - tw / 2), y0 = Math.round(y);
    for (let yy = 0; yy < ch; yy++) {
        for (let xx = 0; xx < tw; xx++) {
            const a = m[yy * tw + xx] / 255, X = x0 + xx, Y = y0 + yy;
            if (a > 0 && X >= 0 && X < W && Y >= 0 && Y < H) over(buf, (Y * W + X) * 4, colour, a);
        }
    }
}

/**
 * The widget's pixels (w.w x w.h RGBA) for track t (or null: all see-through). art: the cover's pixels or
 * null; theme colours: accent for the bar's played part.
 */
function paint(w, t, art, accent) {
    const W = w.w, H = w.h, buf = Buffer.alloc(W * H * 4);
    if (!t || !(t.title || t.artist)) return buf;
    const A = w.art || 100, cx = W / 2, ax = Math.round(cx - A / 2), ay = HALO;
    // the 10 px black edge fading to clear round the cover
    for (let y = Math.max(0, ay - HALO); y < Math.min(H, ay + A + HALO); y++) {
        for (let x = Math.max(0, ax - HALO); x < Math.min(W, ax + A + HALO); x++) {
            const d = outside(x + 0.5, y + 0.5, ax, ay, A, A, RADIUS);
            if (d > 0) over(buf, (y * W + x) * 4, [0, 0, 0], Math.max(0, 1 - d / HALO));
        }
    }
    // the cover (a dark square without one), its corners rounded
    for (let y = 0; y < A; y++) {
        for (let x = 0; x < A; x++) {
            const a = Math.max(0, Math.min(1, 0.5 - outside(x + 0.5, y + 0.5, 0, 0, A, A, RADIUS)));
            if (a <= 0) continue;
            const p = ((ay + y) * W + ax + x) * 4;
            const c = art ? [art[(y * A + x) * 4], art[(y * A + x) * 4 + 1], art[(y * A + x) * 4 + 2]] : [34, 38, 46];
            over(buf, p, [0, 0, 0], 1);
            over(buf, p, c, a);
        }
    }
    const tf = w.titleFont || 'np_title', af = w.artistFont || 'np_artist', maxW = W - 2 * PAD_X - 4;
    line(buf, W, H, fit(t.title, tf, maxW), tf, cx, ay + A + GAP_TITLE, [240, 242, 246]);
    line(buf, W, H, fit(t.artist, af, maxW), af, cx, ay + A + GAP_ARTIST, [170, 178, 190]);
    // the progress bar on its own black rectangle
    if (t.duration > 0 && t.position !== null && t.position !== undefined) {
        const bw = Math.min(200, W - 2 * PAD_X - 4), bx = Math.round(cx - bw / 2), by = ay + A + GAP_BAR;
        rect(buf, W, H, bx - 10, by - 9, bw + 20, 24, 7, [0, 0, 0]);
        rect(buf, W, H, bx, by, bw, 6, 3, [70, 76, 86]);
        const f = Math.max(0, Math.min(1, t.position / t.duration));
        if (f > 0) rect(buf, W, H, bx, by, Math.max(6, bw * f), 6, 3, accent || [64, 170, 255]);
    }
    return buf;
}

module.exports = { TrackSource, paint, cover };
