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
const path = require('path');
const textRaster = require('./hud_text');
const { NowPlaying } = require('./nowplaying.js');
let decode = null;
try { decode = require('./jpeg_decoder.js'); } catch (e) { /* no cover then, a plain square */ }

const IFACES = [{ iface: 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer', instances: ['CarPlayMedia'] }];
// sizes at scale 1 (the layout's "scale" multiplies them; the fonts are baked at their own size)
const HALO = 10;          // px of black fading to clear round the cover
const RADIUS = 10;        // the cover's corners
const GAP_TITLE = 16;     // below the cover's halo: the title's rectangle
const GAP_LINE = 6;       // between the rectangles of the title, the artist and the bar
const PAD_X = 12, PAD_TOP = 5, PAD_BOTTOM = 3;          // round a line of text, its black rectangle
const BAR_W = 200, BAR_H = 24, BAR_LINE = 6;            // the progress bar: its rectangle and its line
const GLOW = 22;
const INK_GAP = 14;        // between the title's letters, the artist's and the bar's line          // px of black glow round the text and the bar, fading to clear
const RETRY_MS = 5000;    // a cover that would not read or decode is tried again after this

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
function cover(file, side, cache, log, since) {
    if (!file) return null;
    // g01-apps: BMW sometimes names a cover it never writes (cover_..._4.jpg: ENOENT) and writes the art as the
    // next one (_5); the newest cover in that folder, written since the track changed, stands in. Once a picture is
    // had for a named file it is kept while that name stays, even when the file it came from goes (BMW clears them).
    const named = String(file);
    if (since && !fs.existsSync(named)) {
        // only a cover written after the track changed (BMW writes the new art after the new metadata; one from up
        // to 10 s before was the last track's), and looked for again each time, so the newest wins
        const alt = newestCover(named, since);
        if (alt) file = alt;
        else if (cache.named === named && cache.px) return cache.px;
    }
    if (cache.named !== named) { cache.named = named; cache.namedPx = null; }
    const why = (s) => {
        // said once a file and reason, tried again after RETRY_MS (BMW may still be writing it)
        cache.failedAt = Date.now();
        if (log && cache.said !== file + s) { cache.said = file + s; log.warn('now playing: cover ' + file + ': ' + s); }
        return null;
    };
    if (!decode) return why('no JPEG decoder');
    let st;
    try { st = fs.statSync(String(file)); } catch (e) { return cache.key && cache.key.indexOf(file + '|') === 0 ? cache.px : why(e.code || e.message); }
    const key = file + '|' + st.size + '|' + st.mtimeMs + '|' + side;
    if (cache.key === key && (cache.px || Date.now() - (cache.failedAt || 0) < RETRY_MS)) return cache.px;
    cache.key = key;
    cache.px = null;
    let img;
    try { img = decode(fs.readFileSync(String(file)), { formatAsRGBA: true, maxMemoryUsageInMB: 64 }); } catch (e) { return why('decode: ' + (e && e.message || e)); }
    if (!img || !img.width || !img.height) return why('no picture in it');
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
    cache.failedAt = 0;
    if (log) log.info('now playing: cover ' + img.width + 'x' + img.height + ' from ' + file);
    return out;
}

/** The newest file beside `file` with its first word ("cover_..."), modified at or after `since` - 1 s; else ''. */
function newestCover(file, since) {
    try {
        const dir = path.dirname(file), base = path.basename(file), pre = base.split(/[_.-]/)[0];
        let best = '', bt = 0;
        fs.readdirSync(dir).forEach((n) => {
            if (n.indexOf(pre) !== 0 || n === base) return;
            const st = fs.statSync(path.join(dir, n));
            if (st.isFile() && st.mtimeMs > bt) { bt = st.mtimeMs; best = path.join(dir, n); }
        });
        return best && bt >= since - 1000 ? best : '';
    } catch (e) { return ''; }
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

/** The text without the characters font has no glyph for, shortened with "…" to fit maxW. */
function fit(s, font, maxW) {
    const glyphs = textRaster.loadFont(font).metrics.glyphs || {};
    s = Array.from(String(s || '')).map((ch) => (glyphs[ch] ? ch : /\s/.test(ch) ? ' ' : '')).join('');
    s = s.replace(/\s+/g, ' ').trim();
    if (!s) return '';
    if (textRaster.measure(s, font, 0) <= maxW) return s;
    while (s.length > 1 && textRaster.measure(s + '…', font, 0) > maxW) s = s.slice(0, -1);
    return s.replace(/\s+$/, '') + '…';
}

/**
 * A black glow round ink (mw x mh, 0-255) placed at ox, oy: like a word processor's glow, opaque by the ink and
 * fading to clear about g px out (two box blurs of the ink, widened). Drawn under what the ink then draws.
 */
function glow(buf, W, H, ink, mw, mh, ox, oy, g) {
    const r = Math.max(1, Math.round(g / 2)), pw = mw + 2 * g, ph = mh + 2 * g;
    let a = new Float32Array(pw * ph), t = new Float32Array(pw * ph);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) a[(y + g) * pw + x + g] = ink[y * mw + x] / 255;
    const pass = (src, dst, horiz) => {
        const n = horiz ? pw : ph, m = horiz ? ph : pw;
        for (let j = 0; j < m; j++) {
            let sum = 0;
            const at = (i) => (horiz ? j * pw + i : i * pw + j);
            for (let i = -r; i <= r; i++) if (i >= 0 && i < n) sum += src[at(i)];
            for (let i = 0; i < n; i++) {
                dst[at(i)] = sum / (2 * r + 1);
                const out = i - r, inn = i + r + 1;
                if (out >= 0) sum -= src[at(out)];
                if (inn < n) sum += src[at(inn)];
            }
        }
    };
    for (let k = 0; k < 2; k++) { pass(a, t, true); pass(t, a, false); }
    for (let y = 0; y < ph; y++) {
        for (let x = 0; x < pw; x++) {
            const v = Math.min(1, a[y * pw + x] * 4.5) * 0.95, X = ox - g + x, Y = oy - g + y;
            if (v > 0.004 && X >= 0 && X < W && Y >= 0 && Y < H) over(buf, (Y * W + X) * 4, [0, 0, 0], v);
        }
    }
}

/** One line centred at cx on a black glow round its letters, its line top at top; returns its bottom (top: none). */
function line(buf, W, H, s, font, cx, top, colour, k) {
    if (!s) return top;
    const tw = Math.ceil(textRaster.measure(s, font, 0)), ch = textRaster.loadFont(font).metrics.cellHeight;
    if (!(tw > 0)) return top;
    const y = top + Math.round(PAD_TOP * k);
    const m = textRaster.mask(tw, ch, s, { font });
    const x0 = Math.round(cx - tw / 2), y0 = Math.round(y);
    glow(buf, W, H, m, tw, ch, x0, y0, Math.round(GLOW * k));
    for (let yy = 0; yy < ch; yy++) {
        for (let xx = 0; xx < tw; xx++) {
            const a = m[yy * tw + xx] / 255, X = x0 + xx, Y = y0 + yy;
            if (a > 0 && X >= 0 && X < W && Y >= 0 && Y < H) over(buf, (Y * W + X) * 4, colour, a);
        }
    }
    return top + ch + Math.round((PAD_TOP + PAD_BOTTOM) * k);
}

/**
 * The widget's pixels (w.w x w.h RGBA) for track t (or null: all see-through). art: the cover's pixels or
 * null; theme colours: accent for the bar's played part.
 */
/** A line's letters: its mask (w x h, the font's cell) and the rows its ink spans (top, bottom: last + 1); null: none. */
function lineInk(str, font) {
    if (!str) return null;
    const w = Math.ceil(textRaster.measure(str, font, 0)), h = textRaster.loadFont(font).metrics.cellHeight;
    if (!(w > 0)) return null;
    const m = textRaster.mask(w, h, str, { font });
    let top = -1, bottom = 0;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (m[y * w + x] > 40) { if (top < 0) top = y; bottom = y + 1; break; }
        }
    }
    return top < 0 ? null : { m, w, h, top, bottom };
}

/** A line's glow and letters, its cell's top-left at x0, y0. */
function drawLine(buf, W, H, L, x0, y0, colour, g) {
    glow(buf, W, H, L.m, L.w, L.h, x0, y0, g);
    for (let yy = 0; yy < L.h; yy++) {
        for (let xx = 0; xx < L.w; xx++) {
            const a = L.m[yy * L.w + xx] / 255, X = x0 + xx, Y = y0 + yy;
            if (a > 0 && X >= 0 && X < W && Y >= 0 && Y < H) over(buf, (Y * W + X) * 4, colour, a);
        }
    }
}

/**
 * The box: w {w, h, art (the cover's side), scale (1: the sizes above), textTop (optional: the title's rectangle
 * at this y in the box, below the cover by default; G01 map leaves a gap there for BMW's own black box in the tach),
 * artGap, lineGap, barGap (optional, px: the cover to the title's letters, the title's letters to the artist's, the
 * artist's to the bar's line), barTop (optional: the bar's rectangle at this y, else below the artist), barLine (the bar's thickness at
 * scale 1, else 6), barColor [r, g, b] (optional: the
 * progress line, else accent)}.
 */
function paint(w, t, art, accent) {
    const W = w.w, H = w.h, buf = Buffer.alloc(W * H * 4);
    if (!t || !(t.title || t.artist)) return buf;
    const k = w.scale || 1, HALO_K = Math.round(HALO * k), R = RADIUS * k;
    const A = w.art || 100, cx = W / 2, ax = Math.round(cx - A / 2), ay = HALO_K;
    // the 10 px black edge fading to clear round the cover
    for (let y = Math.max(0, ay - HALO_K); y < Math.min(H, ay + A + HALO_K); y++) {
        for (let x = Math.max(0, ax - HALO_K); x < Math.min(W, ax + A + HALO_K); x++) {
            const d = outside(x + 0.5, y + 0.5, ax, ay, A, A, R);
            if (d > 0) over(buf, (y * W + x) * 4, [0, 0, 0], Math.max(0, 1 - d / HALO_K));
        }
    }
    // the cover (a dark square without one), its corners rounded
    for (let y = 0; y < A; y++) {
        for (let x = 0; x < A; x++) {
            const a = Math.max(0, Math.min(1, 0.5 - outside(x + 0.5, y + 0.5, 0, 0, A, A, R)));
            if (a <= 0) continue;
            const p = ((ay + y) * W + ax + x) * 4;
            const c = art ? [art[(y * A + x) * 4], art[(y * A + x) * 4 + 1], art[(y * A + x) * 4 + 2]] : [34, 38, 46];
            over(buf, p, [0, 0, 0], 1);
            over(buf, p, c, a);
        }
    }
    const tf = w.titleFont || 'np_title', af = w.artistFont || 'np_artist', maxW = W - 2 * PAD_X * k - 4;
    // the lines by their letters' ink: the artist half INK_GAP below the title's letters, the bar's line INK_GAP
    // below the artist's (a font's cell has room for accents and descenders the text may not use)
    const gap = Math.round(INK_GAP * k);
    let y = w.textTop !== undefined ? w.textTop : ay + A + Math.round(GAP_TITLE * k);
    let inkBottom = null;   // the last line's lowest letter pixel
    [[fit(t.title, tf, maxW), tf, [240, 242, 246]], [fit(t.artist, af, maxW), af, [170, 178, 190]]].forEach(([str, font, colour]) => {
        const L = lineInk(str, font);
        if (!L) return;
        const y0 = inkBottom === null
            ? (w.artGap !== undefined && w.textTop === undefined ? ay + A + w.artGap - L.top : y + Math.round(PAD_TOP * k))
            : inkBottom + (w.lineGap !== undefined ? w.lineGap : Math.round(gap / 2)) - L.top;
        drawLine(buf, W, H, L, Math.round(cx - L.w / 2), y0, colour, Math.round(GLOW * k));
        inkBottom = y0 + L.bottom;
    });
    if (inkBottom !== null) y = inkBottom + (w.barGap !== undefined ? w.barGap : gap) - Math.round(((Math.max(BAR_H, (w.barLine || BAR_LINE) + 18) - (w.barLine || BAR_LINE)) * k) / 2);
    // the progress bar on its own black rectangle
    if (w.barTop !== undefined) y = w.barTop;
    if (t.duration > 0 && t.position !== null && t.position !== undefined && y + Math.max(BAR_H, (w.barLine || BAR_LINE) + 18) * k <= H) {
        const lh = Math.round((w.barLine || BAR_LINE) * k), bh = Math.max(Math.round(BAR_H * k), lh + Math.round(18 * k));
        const bw = Math.min(Math.round(BAR_W * k), W - 2 * PAD_X * k - 4), bx = Math.round(cx - bw / 2), by = y + ((bh - lh) >> 1);
        // the glow round the bar's line, the same width all round (by distance: a blur thins it at the round
        // ends), then the line
        const g = Math.round(GLOW * k);
        for (let yy = Math.max(0, by - g); yy < Math.min(H, by + lh + g); yy++) {
            for (let xx = Math.max(0, bx - g); xx < Math.min(W, bx + bw + g); xx++) {
                const dd = outside(xx + 0.5, yy + 0.5, bx, by, bw, lh, lh / 2);
                const v = dd <= 0 ? 0.95 : 0.95 * Math.pow(Math.max(0, 1 - dd / g), 1.6);
                if (v > 0.004) over(buf, (yy * W + xx) * 4, [0, 0, 0], v);
            }
        }
        rect(buf, W, H, bx, by, bw, lh, lh / 2, [70, 76, 86]);
        const f = Math.max(0, Math.min(1, t.position / t.duration));
        if (f > 0) rect(buf, W, H, bx, by, Math.max(lh, bw * f), lh, lh / 2, w.barColor || accent || [64, 170, 255]);
    }
    return buf;
}

// g01-apps: lineInk / drawLine / GLOW for a text widget with the same glow to black (hud.js, "halo": "black")
module.exports = { TrackSource, paint, cover, lineInk, drawLine, GLOW };
