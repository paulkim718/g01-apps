'use strict';
/**
 * mapmask.js (g01-apps) - the signed distance to a map window's outline, for the "mapmask" widget (hud.js):
 * an R8 picture of the widget's rect at 1/scale size, each texel 128 + d * 127 / range, d the distance in screen
 * px from the texel's centre to the outline (+ outside, - inside), held to +-range. The widget's shader reads it
 * bilinear: an outline of any shape, its edges smooth, for the cost of one texture read a pixel. Made once a
 * layout build, on the CPU: an even-odd fill row by row for inside, then each edge's distance within range of it.
 */

/** poly: [[x, y], ...] screen px, closed (the last joins the first); rect: { x, y, w, h }. Returns { buf, w, h }.
 * sharp: [[x0, y0, x1, y1], ...] boxes; an edge with both ends in one box has no fade (it isn't measured from, so the
 * picture steps from inside to outside across it): G01 map's straight edge under the arrival-time card. */
function build(poly, rect, scale, range, sharp) {
    const inOne = (a, b) => (sharp || []).some((x) => [a, b].every((p) => p[0] >= x[0] && p[0] <= x[2] && p[1] >= x[1] && p[1] <= x[3]));
    scale = scale || 2;
    range = range || 48;
    const W = Math.ceil(rect.w / scale), H = Math.ceil(rect.h / scale);
    const n = poly.length;
    const px = (i) => rect.x + (i + 0.5) * scale, py = (j) => rect.y + (j + 0.5) * scale;
    // inside: even-odd crossings of each row's centre line
    const inside = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) {
        const y = py(j), xs = [];
        for (let k = 0; k < n; k++) {
            const a = poly[k], b = poly[(k + 1) % n];
            if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
        xs.sort((p, q) => p - q);
        for (let m = 0; m + 1 < xs.length; m += 2) {
            const i0 = Math.max(0, Math.ceil((xs[m] - rect.x) / scale - 0.5)), i1 = Math.min(W - 1, Math.floor((xs[m + 1] - rect.x) / scale - 0.5));
            for (let i = i0; i <= i1; i++) inside[j * W + i] = 1;
        }
    }
    // distance: each edge, over the texels within range of it
    const dist = new Float32Array(W * H).fill(range);
    for (let k = 0; k < n; k++) {
        const a = poly[k], b = poly[(k + 1) % n];
        if (inOne(a, b)) continue;
        const ex = b[0] - a[0], ey = b[1] - a[1], ee = ex * ex + ey * ey || 1;
        const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - range - rect.x) / scale));
        const i1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + range - rect.x) / scale));
        const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - range - rect.y) / scale));
        const j1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + range - rect.y) / scale));
        for (let j = j0; j <= j1; j++) {
            const wy = py(j) - a[1];
            for (let i = i0; i <= i1; i++) {
                const wx = px(i) - a[0];
                const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / ee));
                const dx = wx - ex * t, dy = wy - ey * t;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d < dist[j * W + i]) dist[j * W + i] = d;
            }
        }
    }
    const buf = Buffer.alloc(W * H);
    const k = 127 / range;
    for (let p = 0; p < W * H; p++) buf[p] = Math.max(0, Math.min(255, Math.round(128 + (inside[p] ? -dist[p] : dist[p]) * k)));
    return { buf, w: W, h: H, k: 255 / k };
}

module.exports = { build };
