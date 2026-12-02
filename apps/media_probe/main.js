'use strict';
/**
 * Media Probe (g01-apps, TEMPORARY): what BMW's media services say about the track playing, to find
 * the title, artist and album art for a now-playing box on the cluster. Read-only: nowplaying.js (from
 * BMW HUBS, see NOTICE) only subscribes and reads; it never calls a method or writes a field.
 *
 * Pages (Next page): Track, Services, Values (paged), Catalog. Save report: all of it to the app's data
 * folder and the log. Remove: delete apps/media_probe.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { NowPlaying, scanCatalog } = require('./nowplaying.js');

// the interfaces BMW HUBS listens to (its app.json declares them with "*"); instances found in their configs
const IFACES = [
    { iface: 'de.bmw.infotainment.a4a.carplay.CarPlayManager', instances: ['CarPlayManagerInst1'] },
    { iface: 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer', instances: [] },
    { iface: 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', instances: [] },
    { iface: 'de.bmw.infotainment.entertainment.dynamicmediaplayer.DynamicMediaPlayer', instances: [] },
];
const PAGES = ['Track', 'Services', 'Values', 'Catalog'];

/** The cover file a track names: its size if the app can read it, else why not. */
function coverInfo(file) {
    if (!file) return 'none named';
    try { const st = fs.statSync(String(file)); fs.accessSync(String(file), fs.constants.R_OK); return st.size + ' bytes, readable'; }
    catch (e) { return 'not readable (' + (e.code || e.message) + ')'; }
}

/** Every line of the report, the pages' text in one list. */
function reportLines(np, cat) {
    const L = [];
    const t = np.track();
    L.push('MEDIA PROBE ' + new Date().toISOString());
    L.push('== Track');
    if (t) {
        ['title', 'artist', 'album', 'duration', 'position', 'cover', 'from'].forEach((k) => { if (t[k] !== undefined && t[k] !== null && t[k] !== '') L.push(k + ': ' + t[k]); });
        L.push('cover file: ' + coverInfo(t.cover));
    } else L.push('no track found yet');
    L.push('== Services');
    np.status().forEach((s) => L.push(s.iface.split('.').pop() + ' / ' + s.instance + ': ' + (s.available ? 'available' : 'not available') + ', ' + s.fields + ' fields' + (s.error ? ', error ' + s.error : '')));
    L.push('== Values');
    np.values().forEach((v) => L.push(v.key + ' = ' + v.text + (v.changes ? '  (' + v.changes + ' changes)' : '')));
    L.push('== Catalog' + (cat.error ? ' (' + cat.error + ')' : ' (' + (cat.total || 0) + ' interfaces)'));
    cat.hits.forEach((h) => L.push(h.iface + ': ' + h.words.join(', ')));
    return L;
}

mgu.run({
    start(ctx) {
        const log = ctx.log;
        const np = new NowPlaying(ctx.signals, log, IFACES);
        let cat = { error: 'not read yet', hits: [] };
        try { cat = scanCatalog(); } catch (e) { cat = { error: String(e.message || e), hits: [] }; }
        np.start().then(() => log.info('media probe: subscribed ' + JSON.stringify(np.status())), (e) => log.error('media probe: ' + (e && e.stack || e)));
        let page = 0, valuesPage = 0, saved = '';

        ctx.ui.onClick('BTN_PAGE', () => {
            // Values has as many pages as it needs before moving on
            const per = +ctx.settings.get('rows') || 14;
            if (PAGES[page] === 'Values' && (valuesPage + 1) * per < np.values().length) { valuesPage++; return; }
            valuesPage = 0;
            page = (page + 1) % PAGES.length;
        });
        ctx.ui.onClick('BTN_SAVE', () => {
            const L = reportLines(np, cat);
            const file = path.join(ctx.dataDir || '/tmp', 'media_probe_report.txt');
            try { fs.writeFileSync(file, L.join('\n') + '\n'); saved = 'saved ' + file; } catch (e) { saved = 'not saved: ' + e.message; }
            L.forEach((l) => log.info('media probe: ' + l));
        });

        ctx.loop('MAIN', 2, () => {
            const t0 = ctx.theme();
            const cv = ctx.canvas(1600, 520).clear(t0.bg);
            const name = PAGES[page];
            G.frame(cv, t0, ['Media probe: ' + name + ' (' + (page + 1) + ' of ' + PAGES.length + ')'], 0, []);
            const rows = [];
            if (name === 'Track') {
                const t = np.track();
                if (!t) rows.push(['No track found yet. Play something from the phone (CarPlay), then wait a few seconds.', t0.dim]);
                else {
                    rows.push(['Title:  ' + (t.title || '-'), t0.text]);
                    rows.push(['Artist: ' + (t.artist || '-'), t0.text]);
                    rows.push(['Album:  ' + (t.album || '-'), t0.text]);
                    if (t.duration) rows.push(['Length: ' + Math.round(t.duration / 1000) + ' s' + (t.position !== null && t.position !== undefined ? ', at ' + Math.round(t.position / 1000) + ' s' : ''), t0.text]);
                    rows.push(['Cover:  ' + (t.cover || '-') + '  (' + coverInfo(t.cover) + ')', t0.text]);
                    rows.push(['From:   ' + (t.from || '-'), t0.dim]);
                }
            } else if (name === 'Services') {
                np.status().forEach((s) => rows.push([s.iface.split('.').pop() + ' / ' + s.instance + ': ' + (s.available ? 'available' : 'not available') + ', ' + s.fields + ' fields' + (s.error ? ', error ' + s.error : ''), s.available ? t0.text : t0.dim]));
                if (!rows.length) rows.push(['Subscribing...', t0.dim]);
            } else if (name === 'Values') {
                const per = +ctx.settings.get('rows') || 14;
                const all = np.values();
                rows.push(['Values ' + (all.length ? valuesPage * per + 1 : 0) + '-' + Math.min(all.length, (valuesPage + 1) * per) + ' of ' + all.length + ' (Next page for more)', t0.dim]);
                all.slice(valuesPage * per, (valuesPage + 1) * per).forEach((v) => rows.push([v.key + ' = ' + v.text + (v.changes ? '  (' + v.changes + ')' : ''), t0.text]));
            } else {
                rows.push(['Interfaces in the unit\'s catalog naming a title, artist or album' + (cat.error ? ': ' + cat.error : ' (' + (cat.total || 0) + ' in all)'), t0.dim]);
                cat.hits.slice(0, 14).forEach((h) => rows.push([h.iface.replace('de.bmw.infotainment.', '') + ': ' + h.words.slice(0, 5).join(', '), t0.text]));
            }
            const size = name === 'Values' || name === 'Catalog' ? 18 : 24;
            const step = name === 'Values' || name === 'Catalog' ? 25 : 40;
            rows.forEach((r, i) => {
                const s = r[0].length > 150 ? r[0].slice(0, 147) + '...' : r[0];
                cv.text(s, 40, 84 + i * step, size, r[1], { font: 'label', literal: true });
            });
            if (saved) cv.text(saved, 40, 500, 16, t0.dim, { font: 'label', literal: true });
            return ctx.ui.image('MAIN_GFX', cv);
        });
    },
});

module.exports = { coverInfo, reportLines };
