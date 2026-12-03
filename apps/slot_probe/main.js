'use strict';
/**
 * Slot Probe (g01-apps, TEMPORARY diagnostic; remove this folder and the SLOT PROBE blocks in
 * native/cluster-render: src/dcsm2_port.cpp, src/settings.cpp, cluster-render.conf, test/dcsm2_port_test.cpp).
 *
 * 1. The slot table: every slot the KOMBI reports to cluster-render (its status, the content in it, and how it
 *    is mapped), read with cluster-render's op status once a second. Shown on the centre screen, and, with
 *    "Table on cluster", as an image over the left gauge (cluster-render's panel target).
 * 2. The grids: "Next grid" steps a labelled full-screen grid (scene px, 1920x720) through every slot the
 *    KOMBI reports (GRIDS; the map and HUD slots at their targets' own sizes). A photo shows each slot's place and size on the cluster, whether the KOMBI scales the
 *    scene into it (squares stretched), and whether the gauges draw over it.
 * Both cluster drawings show only while the car is parked (kit/parked) and go when it moves.
 * 0.1.4 (2026-12-03): the grid is see-through, to find a full-screen slot for the panel target that leaves BMW's
 * media display in the tach alone (0x203 leaves a black box there).
 */
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { ClusterRender, DEFAULT_PATH } = require('./cluster_render_client.js');

/* ---- a 5x7 pixel font: '#' set, '.' clear ---- */
const FONT = {
    ' ': '.....|.....|.....|.....|.....|.....|.....',
    '0': '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.', '1': '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
    '2': '.###.|#...#|....#|...#.|..#..|.#...|#####', '3': '#####|...#.|..#..|...#.|....#|#...#|.###.',
    '4': '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.', '5': '#####|#....|####.|....#|....#|#...#|.###.',
    '6': '..##.|.#...|#....|####.|#...#|#...#|.###.', '7': '#####|....#|...#.|..#..|.#...|.#...|.#...',
    '8': '.###.|#...#|#...#|.###.|#...#|#...#|.###.', '9': '.###.|#...#|#...#|.####|....#|...#.|.##..',
    'A': '.###.|#...#|#...#|#####|#...#|#...#|#...#', 'B': '####.|#...#|#...#|####.|#...#|#...#|####.',
    'C': '.###.|#...#|#....|#....|#....|#...#|.###.', 'D': '###..|#..#.|#...#|#...#|#...#|#..#.|###..',
    'E': '#####|#....|#....|####.|#....|#....|#####', 'F': '#####|#....|#....|####.|#....|#....|#....',
    'G': '.###.|#...#|#....|#.###|#...#|#...#|.####', 'H': '#...#|#...#|#...#|#####|#...#|#...#|#...#',
    'I': '.###.|..#..|..#..|..#..|..#..|..#..|.###.', 'J': '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
    'K': '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', 'L': '#....|#....|#....|#....|#....|#....|#####',
    'M': '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', 'N': '#...#|#...#|##..#|#.#.#|#..##|#...#|#...#',
    'O': '.###.|#...#|#...#|#...#|#...#|#...#|.###.', 'P': '####.|#...#|#...#|####.|#....|#....|#....',
    'Q': '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#', 'R': '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
    'S': '.####|#....|#....|.###.|....#|....#|####.', 'T': '#####|..#..|..#..|..#..|..#..|..#..|..#..',
    'U': '#...#|#...#|#...#|#...#|#...#|#...#|.###.', 'V': '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
    'W': '#...#|#...#|#...#|#.#.#|#.#.#|#.#.#|.#.#.', 'X': '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
    'Y': '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', 'Z': '#####|....#|...#.|..#..|.#...|#....|#####',
    '.': '.....|.....|.....|.....|.....|.##..|.##..', ':': '.....|.##..|.##..|.....|.##..|.##..|.....',
    '-': '.....|.....|.....|.###.|.....|.....|.....', '/': '....#|....#|...#.|..#..|.#...|#....|#....',
    '(': '...#.|..#..|.#...|.#...|.#...|..#..|...#.', ')': '.#...|..#..|...#.|...#.|...#.|..#..|.#...',
    ',': '.....|.....|.....|.....|.##..|..#..|.#...', '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
    '=': '.....|.....|#####|.....|#####|.....|.....', '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
    '_': '.....|.....|.....|.....|.....|.....|#####', '%': '##..#|##..#|...#.|..#..|.#...|#..##|#..##',
};

/** Draws `text` into `px` (RGBA, width `W`) at x, y with `scale` px per font pixel. */
function drawText(px, W, H, text, x, y, scale, rgba) {
    let cx = x;
    for (const raw of String(text)) {
        const rows = (FONT[raw.toUpperCase()] || FONT['?']).split('|');
        for (let r = 0; r < 7; r++) {
            for (let c = 0; c < 5; c++) {
                if (rows[r][c] !== '#') continue;
                fill(px, W, H, cx + c * scale, y + r * scale, scale, scale, rgba);
            }
        }
        cx += 6 * scale;
    }
    return cx - x;
}

function fill(px, W, H, x, y, w, h, rgba) {
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.floor(x + w)), y1 = Math.min(H, Math.floor(y + h));
    for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
            const i = (yy * W + xx) * 4;
            px[i] = rgba[0]; px[i + 1] = rgba[1]; px[i + 2] = rgba[2]; px[i + 3] = rgba[3];
        }
    }
}

/* ---- the slot table, from cluster-render's status text ---- */
const ROW = /^dcsm: slot (0x[0-9a-f]+) (\w+) content (0x[0-9a-f]+) class (\d+) (\w+)$/;
const SHORT = { disabled: 'OFF', available: 'FREE', occupied: 'USED', unmapped: '-', foreground: 'FG', background: 'BG', invisible: 'INV' };

function parseSlots(text) {
    const rows = [];
    const notes = [];
    String(text).split('\n').forEach((line) => {
        const m = ROW.exec(line.trim());
        if (m) rows.push({ slot: m[1], status: m[2], content: m[3], klass: +m[4], map: m[5] });
        else if (/probe\d{3}|target map/.test(line)) notes.push(line.trim());
    });
    return { rows, notes };
}

function rowText(r) {
    const content = r.content === '0x0' ? '-' : r.content;
    return r.slot + ' ' + (SHORT[r.status] || r.status) + ' ' + content + ' C' + r.klass + ' ' + (SHORT[r.map] || r.map);
}

/* ---- the images ---- */
const TABLE = { x: 30, y: 60, w: 640, h: 580 };   // over the speedometer, on the panel
// the grids, in "Next grid" order: every slot the G01's KOMBI reports (table order), with its
// cluster-render target and scene size. p<slot> targets are full screen (1920x720, cluster-render.conf);
// 0x100, 0x203 and 0x323 are the map, panel and hud targets at their own sizes. 0x103 and 0x105 are left out:
// a target there turns the guide hold (BMW's turn box hidden) off, and both were tested on 2026-12-01.
const GRIDS = [
    { target: 'map', slot: '0x100', w: 1088, h: 480 },
    { target: 'p101', slot: '0x101', w: 1920, h: 720 },
    { target: 'p102', slot: '0x102', w: 1920, h: 720 },
    { target: 'p104', slot: '0x104', w: 1920, h: 720 },
    { target: 'p111', slot: '0x111', w: 1920, h: 720 },
    { target: 'p200', slot: '0x200', w: 1920, h: 720 },
    { target: 'p201', slot: '0x201', w: 1920, h: 720 },
    { target: 'p202', slot: '0x202', w: 1920, h: 720 },
    { target: 'panel', slot: '0x203', w: 1920, h: 720 },
    { target: 'p250', slot: '0x250', w: 1920, h: 720 },
    { target: 'p220', slot: '0x220', w: 1920, h: 720 },
    { target: 'p300', slot: '0x300', w: 1920, h: 720 },
    { target: 'p301', slot: '0x301', w: 1920, h: 720 },
    { target: 'p302', slot: '0x302', w: 1920, h: 720 },
    { target: 'p311', slot: '0x311', w: 1920, h: 720 },
    { target: 'p321', slot: '0x321', w: 1920, h: 720 },
    { target: 'p322', slot: '0x322', w: 1920, h: 720 },
    { target: 'hud', slot: '0x323', w: 800, h: 480 },
    { target: 'p330', slot: '0x330', w: 1920, h: 720 },
    { target: 'p331', slot: '0x331', w: 1920, h: 720 },
    { target: 'p332', slot: '0x332', w: 1920, h: 720 },
    { target: 'p350', slot: '0x350', w: 1920, h: 720 },
    { target: 'p351', slot: '0x351', w: 1920, h: 720 },
    { target: 'p352', slot: '0x352', w: 1920, h: 720 },
    { target: 'p361', slot: '0x361', w: 1920, h: 720 },
    { target: 'p371', slot: '0x371', w: 1920, h: 720 },
    { target: 'p372', slot: '0x372', w: 1920, h: 720 },
    { target: 'p373', slot: '0x373', w: 1920, h: 720 },
];

function tableImage(slots, stamp) {
    const { w: W, h: H } = TABLE;
    const px = Buffer.alloc(W * H * 4);
    fill(px, W, H, 0, 0, W, H, [0, 0, 0, 225]);
    fill(px, W, H, 0, 0, W, 3, [255, 196, 0, 255]);
    drawText(px, W, H, 'SLOT PROBE  ' + slots.rows.length + ' SLOTS  ' + stamp, 10, 10, 2, [255, 196, 0, 255]);
    const perCol = 25, colW = W / 2, lineH = 21;
    slots.rows.slice(0, perCol * 2).forEach((r, i) => {
        const col = Math.floor(i / perCol), row = i % perCol;
        const colour = r.status === 'disabled' ? [150, 150, 150, 255] : r.map === 'foreground' ? [120, 230, 140, 255] : [255, 255, 255, 255];
        drawText(px, W, H, rowText(r), 10 + col * colW, 40 + row * lineH, 2, colour);
    });
    if (slots.rows.length > perCol * 2) drawText(px, W, H, '+' + (slots.rows.length - perCol * 2) + ' MORE ON THE CENTRE SCREEN', 10, H - 22, 2, [255, 120, 120, 255]);
    if (!slots.rows.length) drawText(px, W, H, 'NO SLOT TABLE YET', 10, 60, 3, [255, 120, 120, 255]);
    return px;
}

function gridImage(g) {
    const W = g.w, H = g.h, name = 'SLOT ' + g.slot;
    const px = Buffer.alloc(W * H * 4);
    // see-through (0.1.4): BMW's own gauges and media display show between the lines, or the slot hides them
    for (let x = 0; x < W; x += 40) fill(px, W, H, x, 0, x % 120 === 0 ? 3 : 1, H, x % 120 === 0 ? [255, 210, 0, 255] : [200, 200, 200, 255]);
    for (let y = 0; y < H; y += 40) fill(px, W, H, 0, y, W, y % 120 === 0 ? 3 : 1, y % 120 === 0 ? [255, 210, 0, 255] : [200, 200, 200, 255]);
    for (let x = 120; x < W; x += 120) drawText(px, W, H, String(x), x + 5, 46, 2, [255, 255, 255, 255]);
    for (let y = 40; y < H - 40; y += 40) drawText(px, W, H, String(y), 5, y + 5, 2, [255, 255, 255, 255]);   // clear of BL
    fill(px, W, H, 0, 0, W, 5, [255, 40, 40, 255]); fill(px, W, H, 0, H - 5, W, 5, [255, 40, 40, 255]);
    fill(px, W, H, 0, 0, 5, H, [255, 40, 40, 255]); fill(px, W, H, W - 5, 0, 5, H, [255, 40, 40, 255]);
    fill(px, W, H, W / 2 - 1, H / 2 - 30, 3, 60, [255, 0, 255, 255]); fill(px, W, H, W / 2 - 30, H / 2 - 1, 60, 3, [255, 0, 255, 255]);
    drawText(px, W, H, 'TL', 10, 10, 3, [255, 255, 255, 255]);
    drawText(px, W, H, 'TR', W - 50, 10, 3, [255, 255, 255, 255]);
    drawText(px, W, H, 'BL', 10, H - 32, 3, [255, 255, 255, 255]);
    drawText(px, W, H, 'BR', W - 50, H - 32, 3, [255, 255, 255, 255]);
    drawText(px, W, H, name.toUpperCase() + ' ' + W + 'X' + H, W / 2 + 40, H / 2 + 12, 3, [255, 0, 255, 255]);
    return px;
}

mgu.run({
    start(ctx) {
        const log = ctx.log;
        const config = (ctx.spec && ctx.spec.config) || {};
        const parked = require('./kit/parked').watch(ctx, log);
        const cr = new ClusterRender('slot_probe', config.socketPath || DEFAULT_PATH);
        let slots = { rows: [], notes: [] };
        let statusAt = 0;
        let wantTable = false;
        let wantGrid = null;           // an entry of GRIDS, or null
        let tableRef = null, gridRef = null, gridOn = null;
        const states = {};             // layer ref -> its last state (and reason)
        const targets = {};            // target name -> its last state, holder, reason

        cr.on('layer', (ref, state, reason) => { states[ref] = state + (reason ? ' (' + reason + ')' : ''); });
        cr.on('target', (name, state, holder, reason) => { targets[name] = state + (holder ? ' by ' + holder : '') + (reason ? ' (' + reason + ')' : ''); });
        cr.on('status', (text) => { slots = parseSlots(text); statusAt = Date.now(); });
        cr.on('error', (e) => log.warn('slot probe: ' + (e && e.message || e)));
        cr.connect();

        const sync = () => {
            const ok = !parked.moving();
            // the p<slot> targets share the panel's scene id: never the table (on the panel) with one of them
            const probeUp = !!(wantGrid && /^p\d/.test(wantGrid.target));
            // the table over the speedometer
            if (wantTable && ok && !probeUp) {
                if (tableRef === null) tableRef = cr.image({ target: 'panel', klass: 'overlay', z: 50, x: TABLE.x, y: TABLE.y, w: TABLE.w, h: TABLE.h, iw: TABLE.w, ih: TABLE.h });
                cr.pixels(tableRef, null, tableImage(slots, new Date().toTimeString().slice(0, 8)));
            } else if (tableRef !== null) {
                cr.drop(tableRef); tableRef = null;
            }
            // the grid in one slot
            if (gridRef !== null && (!ok || wantGrid !== gridOn)) { cr.drop(gridRef); gridRef = null; gridOn = null; }
            if (ok && wantGrid && gridRef === null) {
                const g = wantGrid;
                gridRef = cr.image({ target: g.target, klass: 'content', x: 0, y: 0, w: g.w, h: g.h, iw: g.w, ih: g.h });
                cr.pixels(gridRef, null, gridImage(wantGrid));
                gridOn = wantGrid;
            }
        };
        let askedAt = 0;
        setInterval(() => {
            try {
                const every = (+ctx.settings.get('every') || 1) * 1000;   // the setting "Read the slot table every"
                if (Date.now() - askedAt >= every - 50) { askedAt = Date.now(); cr.status(); }
                sync();
            } catch (e) { log.warn('slot probe: ' + e.message); }
        }, 1000);

        ctx.ui.onClick('BTN_TABLE', () => { wantTable = !wantTable; sync(); });
        ctx.ui.onClick('BTN_NEXT', () => { wantGrid = GRIDS[(GRIDS.indexOf(wantGrid) + 1) % GRIDS.length]; sync(); });
        ctx.ui.onClick('BTN_GRIDOFF', () => { wantGrid = null; sync(); });

        // the centre screen: the whole table, and what the cluster drawings are doing
        ctx.loop('MAIN', 2, () => {
            const t = ctx.theme();
            const cv = ctx.canvas(1600, 520).clear(t.bg);
            G.frame(cv, t, ['Slot probe'], 0, [parked.moving() && { text: 'DRIVING: CLUSTER OFF' }]);
            const age = statusAt ? Math.round((Date.now() - statusAt) / 1000) + ' s ago' : 'no answer yet';
            cv.text('Slots the cluster reports: ' + slots.rows.length + ' (status ' + age + ')', 40, 82, 24, t.accent, { font: 'bold' });
            const perCol = 13;
            slots.rows.slice(0, perCol * 3).forEach((r, i) => {
                const col = Math.floor(i / perCol), row = i % perCol;
                cv.text(rowText(r), 40 + col * 520, 118 + row * 27, 20, r.status === 'disabled' ? t.dim : t.text, { font: 'label' });
            });
            const line = (s, y) => cv.text(s, 40, y, 18, t.dim, { font: 'label' });
            line('Table on cluster: ' + (wantTable ? (tableRef !== null ? states[tableRef] || 'asked' : wantGrid && /^p\d/.test(wantGrid.target) ? 'hidden while this grid is up' : 'waiting (parked only)') : 'off'), 480);
            line('Grid: ' + (wantGrid ? 'slot ' + wantGrid.slot + ' (' + wantGrid.w + 'x' + wantGrid.h + ', ' + (GRIDS.indexOf(wantGrid) + 1) + ' of ' + GRIDS.length + '): ' + (gridRef !== null ? states[gridRef] || 'asked' : 'waiting (parked only)') + '; target ' + (targets[wantGrid.target] || '?') : 'off'), 505);
            return ctx.ui.image('MAIN_GFX', cv);
        });
    },
});

// for a host check of the images (node -e): the drawing, without the head unit
module.exports = { tableImage, gridImage, parseSlots, rowText };
