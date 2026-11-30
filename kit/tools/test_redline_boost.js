'use strict';
// Redline's boost reader (apps/redline/boostdme.js): each source's scaling and byte position, the fallback order,
// the outside air pressure subtracted (and kept for a minute), staleness and the retry after failures. A stand-in
// link with crafted replies. Node 8 compatible.
const path = require('path');
const TH = require('./redline_test_harness');
TH.hookKit();
const BoostWatch = require(path.join(TH.ROOT, 'apps', 'redline', 'boostdme'));
const tally = TH.counter(), ok = tally.ok, sleep = TH.sleep;
const near = (a, b, eps) => typeof a === 'number' && Math.abs(a - b) < (eps || 1e-6);

/** A fake ReadOnlyDiag: answers(key) -> reply bytes or null, key 'F470' / 'OBD 0B' / 'F433' ... */
function fakeLink(answers) {
    const l = { asked: [], woken: 0, bad: 0 };
    l.wake = (t) => { if (t === 0x12) l.woken++; };
    l.physical = (target, sid, data, timeoutMs, accept) => {
        const key = sid === 0x01 ? 'OBD ' + data[0].toString(16).toUpperCase() : data.map((b) => (b < 16 ? '0' : '') + b.toString(16).toUpperCase()).join('');
        l.asked.push(key);
        const r = target === 0x12 ? answers(key) : null;
        if (r && !accept(r)) l.bad++;
        return Promise.resolve(r || null);
    };
    return l;
}
const REFUSE = (sid) => [0x7F, sid, 0x31];
const u16 = (v) => [v >> 8, v & 0xFF];
const kpa32 = (k) => u16(Math.round(k * 32));
// 22 F470: A = support bits, B-C commanded boost A, D-E actual boost A (at 3), F-G / H-I bank B
const f470 = (actual) => [0x62, 0xF4, 0x70, 0x05].concat(kpa32(200), kpa32(actual), [0, 0, 0, 0]);
const BARO_OK = (k) => (k === 'F433' ? [0x62, 0xF4, 0x33, 98] : null);

async function make(answers) {
    const logs = [], link = fakeLink(answers);
    const w = new BoostWatch({ log: { info: (m) => logs.push('I ' + m), warn: (m) => logs.push('W ' + m) } }, () => link);
    w.start(); w.stop();
    await sleep(15);
    return { w: w, link: link, logs: logs };
}
async function poll(w) { w.busy = false; w._poll(); await sleep(15); }

(async () => {
    // 1. F470 actual (bytes 3-4) minus F433: 248 kPa - 98 kPa = 1.5 bar
    let s = await make((k) => BARO_OK(k) || (k === 'F470' ? f470(248) : null));
    ok(near(s.w.value(), 1.5), 'F470 actual minus baro (' + s.w.value() + ')');
    ok(s.link.asked.join() === 'F433,F470' && s.link.bad === 0, 'baro then F470 asked, replies accepted (' + s.link.asked + ')');
    ok(s.link.woken === 1, 'woken on start');
    ok(s.logs.some((m) => /boost: read from the engine unit \(F470\)/.test(m)), 'source logged (' + s.logs + ')');
    ok(s.w.worked(), 'worked() after a reading');

    // 2. baro read once a minute, not every poll
    s.link.asked.length = 0;
    await poll(s.w);
    ok(s.link.asked.join() === 'F470', 'baro not asked again within a minute (' + s.link.asked + ')');

    // 3. F470 refused: F487 (bytes 1-2), 150 kPa - 98 = 0.52 bar
    s = await make((k) => BARO_OK(k) || (k === 'F470' ? REFUSE(0x22) : k === 'F487' ? [0x62, 0xF4, 0x87, 0x01].concat(kpa32(150), [0, 0]) : null));
    ok(near(s.w.value(), 0.52), 'F487 fallback (' + s.w.value() + ')');
    s.link.asked.length = 0;
    await poll(s.w);
    ok(s.link.asked[0] === 'F487', 'the one that answered is asked first next time (' + s.link.asked + ')');

    // 4. only OBD service 01: 01 0B and 01 33; vacuum comes out negative
    s = await make((k) => (k === 'OBD 33' ? [0x41, 0x33, 100] : k === 'OBD B' ? [0x41, 0x0B, 40] : k.indexOf('OBD') < 0 ? REFUSE(0x22) : null));
    ok(near(s.w.value(), -0.6), 'OBD 0B with OBD 33 baro, vacuum negative (' + s.w.value() + ')');
    ok(s.link.asked.join() === 'F433,OBD 33,F470,F487,F40B,OBD B', 'order F433, 01 33, F470, F487, F40B, 01 0B (' + s.link.asked + ')');

    // 5. no baro at all: 101.3 kPa
    s = await make((k) => (k === 'F40B' ? [0x62, 0xF4, 0x0B, 201] : null));
    ok(near(s.w.value(), 0.997), 'no baro: 101.3 kPa used (' + s.w.value() + ')');

    // 6. out of range skipped: F470 at 0xFFFF / 32 = 2048 kPa falls through
    s = await make((k) => BARO_OK(k) || (k === 'F470' ? [0x62, 0xF4, 0x70, 5, 0, 0, 0xFF, 0xFF, 0, 0, 0, 0] : k === 'F487' ? [0x62, 0xF4, 0x87, 1].concat(kpa32(198), [0, 0]) : null));
    ok(near(s.w.value(), 1.0), 'implausible F470 skipped (' + s.w.value() + ')');

    // 7. stale after 1.5 s
    s = await make((k) => BARO_OK(k) || (k === 'F470' ? f470(148) : null));
    const realNow = Date.now, t0 = realNow();
    s.w.t = t0;
    Date.now = () => t0 + 1400; ok(s.w.value() !== null, 'fresh at 1.4 s');
    Date.now = () => t0 + 1600; ok(s.w.value() === null, 'stale at 1.6 s');
    Date.now = realNow;

    // 8. nothing answers: logged once after 3 tries, then left alone for a minute (and woken when tried again)
    s = await make(() => null);
    await poll(s.w); await poll(s.w);
    ok(s.w.fails === 3 && s.logs.filter((m) => /gives no boost/.test(m)).length === 1, '3 misses logged once (' + s.logs + ')');
    s.link.asked.length = 0;
    await poll(s.w);
    ok(s.link.asked.length === 0, 'not asked within the minute');
    s.w.triedT -= 61000;
    const woken = s.link.woken;
    await poll(s.w);
    ok(s.link.asked.length > 0 && s.link.woken === woken + 1, 'asked and woken after a minute');
    ok(s.w.value() === null && !s.w.worked(), 'no value, never worked');

    // 9. the link not up yet: nothing asked, not counted as a miss
    s = await make(() => null);
    const down = s.link; down.ready = false; s.w.fails = 0; down.asked.length = 0;
    await poll(s.w);
    ok(down.asked.length === 0 && s.w.fails === 0, 'link not ready: nothing asked, no miss');

    console.log('redline boost: ' + tally.checks + ' checks, ' + tally.fails + ' failed');
    process.exit(tally.fails ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e.stack || e)); process.exit(1); });
