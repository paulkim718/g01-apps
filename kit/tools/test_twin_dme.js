'use strict';
/**
 * test_twin_dme.js - engines with two engine units (the V8s: N63 / S63 / S68): the master at 0x12 runs bank 1,
 * the second unit at 0x13 bank 2 (kit/runtime/twin_dme.js). Stand-in links with crafted replies, no car or SDK:
 *   - TwinDme: which SGBD indexes have a second unit, the question asked once, kept, retried, never throwing; the V8's
 *     Auto redline (the index, or the VIN's maker code: N63 or an M car's S63 / S68);
 *   - Redline knock (the larger retard of the two banks) and fuel (both banks' 5656 added, else OBD 5E, never half);
 *   - M Vitals' misfire counter: bank 2's cylinders from the second unit after the master's; bank 2's boost beside bank 1's;
 *   - Live Data's Useful lists (cylinders 7 / 8, bank 2's) and the app itself on a V8 and on a B58: the Engine page,
 *     what is asked of which unit;
 *   - a single-unit engine (B58) never has 0x13 asked anything, everywhere; nor does an index that isn't a V8's pair.
 *   node kit/tools/test_twin_dme.js
 * Node 8 compatible (the head unit's).
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const ROOT = path.join(__dirname, '..', '..'), KIT = path.join(ROOT, 'kit', 'runtime');
const TwinDme = require(path.join(KIT, 'twin_dme'));
const { DidReader } = require(path.join(KIT, 'dids'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = (p) => fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), p));
const quiet = { info() {}, warn() {}, error() {} };
const rmTree = (p) => { try { fs.readdirSync(p).forEach((f) => { const q = path.join(p, f); if (fs.lstatSync(q).isDirectory()) rmTree(q); else fs.unlinkSync(q); }); fs.rmdirSync(p); } catch (e) { /* gone */ } };

const hex2 = (b) => (b < 16 ? '0' : '') + b.toString(16).toUpperCase();
const u16 = (v) => [(v >> 8) & 0xFF, v & 0xFF];
// OTHER: an index BMW lists with a unit at 0x13 that isn't a V8's: one engine unit, as before
const B58 = '0F26E8', V8 = '0F242C', OTHER = '0F1380';
/** F150 reply with an SGBD index ('0F242C') */
const f150 = (index) => [0x62, 0xF1, 0x50].concat([0, 2, 4].map((i) => parseInt(index.slice(i, i + 2), 16)));

/**
 * A stand-in link (kit/diag.js / readonly-diag.js physical()): units = { 0x12: answer(key, sid, data), 0x13: ... };
 * key = '22 F150', '06 A2', '01 5E'. An address without a function never answers. asked: ['12:22 F150', ...]
 */
function fakeLink(units) {
    // misses: requests in a row each address left unanswered, as kit/readonly-diag.js counts them
    const l = { asked: [], woken: [], available: true, ready: true, p: {}, misses: {} };
    l.wake = (t) => l.woken.push(t);
    l.silent = () => false;
    l.physical = (target, sid, data, timeoutMs, accept) => {
        const key = hex2(sid) + ' ' + (sid === 0x22 ? data.map(hex2).join('') : data.map(hex2).join(' '));
        l.asked.push(hex2(target) + ':' + key);
        (l.waits || (l.waits = {}))[hex2(target) + ':' + key] = timeoutMs;
        const f = units[target];
        const r = f ? f(key, sid, data) : null;
        if (l.misses) l.misses[target] = r ? 0 : (l.misses[target] || 0) + 1;
        if (r && accept && !accept(r)) throw new Error('reply not accepted: ' + r.map(hex2).join(' ') + ' for ' + key);
        return Promise.resolve(r || null);
    };
    l.read = (target, did) => l.physical(target, 0x22, [did >> 8, did & 0xFF], 1500, null);
    l.readMany = () => Promise.resolve([0x7F, 0x22, 0x13]);     // one identifier a request
    return l;
}
const asked13 = (l) => l.asked.filter((k) => /^13:/.test(k));

const cases = [];
const test = (name, fn) => cases.push([name, fn]);

/* ---------- TwinDme ---------- */
test('TwinDme: the index table is BMW\'s V8 pairs, nothing else', () => {
    // (checked against Live Data's SGBD index when that app was here: BMW's 8 V8 pairs)
    assert.strictEqual(TwinDme.TWIN.length, 8);
    assert.strictEqual(new Set(TwinDme.TWIN.map((i) => i.toLowerCase())).size, 8);
    assert.strictEqual(TwinDme.isTwinIndex(V8), true);
    assert.strictEqual(TwinDme.isTwinIndex('0f242c'), true, 'any case');
    [B58, '0F1F70', OTHER, '', null, undefined, 42, 'constructor', '__proto__', 'indexOf'].forEach((x) => assert.strictEqual(TwinDme.isTwinIndex(x), false, String(x)));
});

test('TwinDme: detect() on a V8, kept for the next start', async () => {
    const dir = tmp('twin-'), l = fakeLink({ 0x12: (k) => (k === '22 F150' ? f150(V8) : null) });
    try {
        const t = new TwinDme(l, { dataDir: dir, log: quiet });
        assert.strictEqual(t.twin, null);
        assert.strictEqual(t.perBank, 0);
        assert.strictEqual(await t.detect(), true);
        assert.strictEqual(t.perBank, 4);
        assert.strictEqual(t.index, V8);
        assert.strictEqual(await t.detect(), true);
        assert.deepStrictEqual(l.asked, ['12:22 F150'], 'asked once a start');
        const t2 = new TwinDme(() => null, { dataDir: dir, log: quiet });
        assert.strictEqual(t2.twin, true, 'known at the next start before any reply');
        assert.strictEqual(t2.perBank, 4);
    } finally { rmTree(dir); }
});

/** a 22 F190 reply: the VIN's 17 characters */
const f190 = (vin) => [0x62, 0xF1, 0x90].concat(vin.split('').map((c) => c.charCodeAt(0)));

test('TwinDme: a V8 Auto redline, from the index or the VIN maker code (asked once, only with vin: true)', async () => {
    const Engine = require(path.join(KIT, 'engine'));
    const unit = (index, vin) => fakeLink({ 0x12: (k) => (k === '22 F150' ? f150(index) : k === '22 F190' ? (vin ? f190(vin) : [0x7F, 0x22, 0x31]) : null) });
    const dir = tmp('twin-'), logs = [];
    const log = { info: (m) => logs.push(m), warn() {}, error() {} };
    try {
        // DME8FF (N63TU2/3 or S63TU4): an M5 (WBS) 7200, a M550i (WBA) 6500
        let l = unit(V8, 'WBSJF0C51JB000000'), t = new TwinDme(l, { dataDir: dir, log, vin: true });
        assert.strictEqual(t.redline, null, 'not known yet');
        await t.detect();
        assert.strictEqual(t.redline, 7200);
        assert.deepStrictEqual(l.asked, ['12:22 F150', '12:22 F190']);
        assert.ok(!logs.join(' ').includes('JF0C51'), 'the VIN never logged: ' + logs.join(' | '));
        const t2 = new TwinDme(() => null, { dataDir: dir, log: quiet, vin: true });
        assert.strictEqual(t2.redline, 7200, 'kept for the next start');
        l = unit(V8, 'WBSJF0C51JB000000'); const t3 = new TwinDme(l, { dataDir: dir, log: quiet, vin: true });
        await t3.detect();
        assert.deepStrictEqual(l.asked, [], 'the next start: nothing asked (the answer and its maker code kept)');
        rmTree(dir);
        const dir2 = tmp('twin-');
        l = unit(V8, 'WBAJS0C00LB000000'); t = new TwinDme(l, { dataDir: dir2, log: quiet, vin: true });
        await t.detect();
        assert.strictEqual(t.redline, 6500, 'a WBA car: N63');
        rmTree(dir2);
        // a US-built X5 / X6 (5YM: the X5 M, but some others too): not known, the profile's; kept, not asked again
        const dir3 = tmp('twin-');
        l = unit(V8, '5YMJU0C00L9000000'); t = new TwinDme(l, { dataDir: dir3, log: quiet, vin: true }); await t.detect();
        assert.strictEqual(t.redline, null); assert.strictEqual(t.m, null);
        l = unit(V8, '5YMJU0C00L9000000'); t = new TwinDme(l, { dataDir: dir3, log: quiet, vin: true }); await t.detect();
        assert.deepStrictEqual(l.asked, [], '5YM kept: nothing asked the next start');
        const kept = JSON.parse(fs.readFileSync(path.join(dir3, 'twin_dme.json'), 'utf8'));
        assert.ok(typeof kept.at === 'number' && Math.abs(Date.now() - kept.at) < 60000, 'its time kept');
        delete kept.at;
        assert.deepStrictEqual(kept, { twin: true, index: V8, wmi: '5YM' });
        rmTree(dir3);
        t = new TwinDme(unit(V8, null), { log: quiet, vin: true }); await t.detect();
        assert.strictEqual(t.redline, null);
        // the older indexes say it themselves: no VIN asked
        l = unit('0F1A20', 'WBSXXXXXXXXXXXXXX'); t = new TwinDme(l, { log: quiet, vin: true }); await t.detect();
        assert.strictEqual(t.redline, 6500); assert.deepStrictEqual(l.asked, ['12:22 F150']);
        t = new TwinDme(unit('0F1A10'), { log: quiet, vin: true }); await t.detect();
        assert.strictEqual(t.redline, 7200);
        // without vin: true (Live Data) the VIN is never asked; one engine unit: none
        l = unit(V8, 'WBSJF0C51JB000000'); t = new TwinDme(l, { log: quiet }); await t.detect();
        assert.deepStrictEqual(l.asked, ['12:22 F150']); assert.strictEqual(t.redline, null);
        l = unit(B58, 'WBSJF0C51JB000000'); t = new TwinDme(l, { log: quiet, vin: true }); await t.detect();
        assert.deepStrictEqual(l.asked, ['12:22 F150']); assert.strictEqual(t.redline, null);
        // Engine: the Auto redline from setAuto(), the setting first, a diesel never
        const S = { engine: 'auto', redline: 0, rpmScale: 0 };
        const edir = tmp('eng-'), e = new Engine({ settings: { get: (k) => S[k] }, dataDir: edir, log: quiet });
        let calls = 0; e.onChange(() => calls++);
        assert.strictEqual(e.redline(), 7000);
        e.setAuto(6500);
        assert.strictEqual(e.redline(), 6500); assert.strictEqual(e.scaleMax(), 8000); assert.strictEqual(calls, 1);
        e.setAuto(6500); assert.strictEqual(calls, 1, 'the same: no change');
        S.redline = 6800; assert.strictEqual(e.redline(), 6800, 'the setting first');
        S.redline = 0; S.engine = 'diesel'; assert.strictEqual(e.redline(), 5000, 'a diesel: its profile');
        S.engine = 'auto'; e.setAuto(null); assert.strictEqual(e.redline(), 7000);
        rmTree(edir);
    } finally { rmTree(dir); }
});

test('TwinDme: a stored answer trusted for 90 days, then asked again; a file without its time asked', async () => {
    const dir = tmp('twin-'), file = path.join(dir, 'twin_dme.json');
    const unit = (index) => fakeLink({ 0x12: (k) => (k === '22 F150' ? f150(index) : null) });
    const start = async (index, stored) => {
        if (stored) fs.writeFileSync(file, JSON.stringify(stored));
        const l = unit(index), t = new TwinDme(l, { dataDir: dir, log: quiet });
        const v = await t.detect();
        return { l, t, v };
    };
    try {
        const now = Date.now(), DAY = 24 * 3600 * 1000;
        // a B58 checked yesterday: nothing asked, one unit
        let r = await start(B58, { twin: false, index: B58, wmi: null, at: now - DAY });
        assert.deepStrictEqual(r.l.asked, []); assert.strictEqual(r.v, false);
        // a V8 checked yesterday: two units, nothing asked
        r = await start(V8, { twin: true, index: V8, wmi: null, at: now - DAY });
        assert.deepStrictEqual(r.l.asked, []); assert.strictEqual(r.v, true); assert.strictEqual(r.t.perBank, 4);
        // checked 60 days ago: still nothing asked
        r = await start(V8, { twin: true, index: V8, wmi: null, at: now - 60 * DAY });
        assert.deepStrictEqual(r.l.asked, []); assert.strictEqual(r.v, true);
        // checked 91 days ago: asked again (and the answer corrected: this head unit is in a B58 now)
        r = await start(B58, { twin: true, index: V8, wmi: null, at: now - 91 * DAY });
        assert.deepStrictEqual(r.l.asked, ['12:22 F150']); assert.strictEqual(r.v, false);
        // a time ahead of the clock (the clock set back): asked; a file without a time (written before): asked
        r = await start(V8, { twin: true, index: V8, wmi: null, at: now + DAY });
        assert.deepStrictEqual(r.l.asked, ['12:22 F150']);
        r = await start(V8, { twin: true, index: V8 });
        assert.deepStrictEqual(r.l.asked, ['12:22 F150']);
        // an app that wants the VIN's maker code and has none yet: asked, though the answer is fresh
        fs.writeFileSync(file, JSON.stringify({ twin: true, index: V8, wmi: null, at: now - DAY }));
        const l = fakeLink({ 0x12: (k) => (k === '22 F150' ? f150(V8) : k === '22 F190' ? f190('WBAJS0C00LB000000') : null) });
        const t = new TwinDme(l, { dataDir: dir, log: quiet, vin: true });
        await t.detect();
        assert.deepStrictEqual(l.asked, ['12:22 F150', '12:22 F190']); assert.strictEqual(t.redline, 6500);
    } finally { rmTree(dir); }
});

test('TwinDme: a kept V8 whose second unit stops answering (the master answering): the index asked again, once a start', async () => {
    const dir = tmp('twin-'), file = path.join(dir, 'twin_dme.json');
    const fresh = { twin: true, index: V8, wmi: null, at: Date.now() - 3600 * 1000 };
    const gone = /second unit [(]0x13[)] stopped answering/;
    // a head unit moved from a V8 to a B58: the link's own count (kit/readonly-diag.js)
    const make = (index, misses) => {
        fs.writeFileSync(file, JSON.stringify(fresh));
        const logs = [], l = fakeLink({ 0x12: (k) => (k === '22 F150' ? f150(index) : null) });
        l.misses = misses;
        return { l, logs, t: new TwinDme(l, { dataDir: dir, log: { info: (m) => logs.push(m), warn() {}, error() {} } }) };
    };
    try {
        let r = make(B58, { 0x12: 0, 0x13: 2 });
        assert.strictEqual(await r.t.detect(), true); assert.deepStrictEqual(r.l.asked, [], 'two misses: not yet');
        r.l.misses[0x13] = 3;
        assert.strictEqual(await r.t.detect(), false, 'three: asked, and one unit now');
        assert.deepStrictEqual(r.l.asked, ['12:22 F150']);
        assert.ok(r.logs.some((m) => gone.test(m)), r.logs.join(' | '));
        assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).twin, false, 'kept: one unit');
        // the master not answering either (cranking, the bus down), or not asked yet: nothing asked
        r = make(B58, { 0x12: 1, 0x13: 5 });
        await r.t.detect(); assert.deepStrictEqual(r.l.asked, []);
        r = make(B58, { 0x13: 5 });
        await r.t.detect(); assert.deepStrictEqual(r.l.asked, []);
        // a real V8 whose second unit was only slow: still two units, and not asked again this start
        r = make(V8, { 0x12: 0, 0x13: 5 });
        assert.strictEqual(await r.t.detect(), true); assert.deepStrictEqual(r.l.asked, ['12:22 F150']);
        r.l.misses[0x13] = 9;
        assert.strictEqual(await r.t.detect(), true); assert.deepStrictEqual(r.l.asked, ['12:22 F150'], 'once a start');
        // one unit kept: its silence at 0x13 is normal, nothing asked
        fs.writeFileSync(file, JSON.stringify({ twin: false, index: B58, wmi: null, at: Date.now() }));
        const l1 = fakeLink({ 0x12: () => f150(B58) });
        l1.misses = { 0x12: 0, 0x13: 9 };
        await new TwinDme(l1, { dataDir: dir, log: quiet }).detect();
        assert.deepStrictEqual(l1.asked, []);
        // a link without a count (kit/diag.js): slaveReply(); an answer in between starts the count again
        r = make(B58, null);
        [false, false, true, false, false].forEach((ok) => r.t.slaveReply(ok));
        await r.t.detect(); assert.deepStrictEqual(r.l.asked, [], 'two in a row');
        r.t.slaveReply(false);
        assert.strictEqual(await r.t.detect(), false); assert.deepStrictEqual(r.l.asked, ['12:22 F150'], 'three in a row');
    } finally { rmTree(dir); }
});

test('TwinDme: another app\'s refusal while the index is asked: not taken for the answer; the VIN asked again', async () => {
    // the master's answer comes after another app's refusal: the answer counts (a real link waits for its own reply;
    // this stand-in answers with the first frame, so a refusal first stands for the answer not arriving in time)
    let n = 0;
    const l = fakeLink({ 0x12: (k) => (k === '22 F150' ? (n++ ? f150(V8) : [0x7F, 0x22, 0x31]) : k === '22 F190' ? f190('WBSJF0C51LB000001') : null) });
    let t = new TwinDme(l, { log: quiet, vin: true });
    assert.strictEqual(await t.detect(), null, 'a refusal: no answer');
    t.triedT -= TwinDme.RETRY_MS + 1;
    assert.strictEqual(await t.detect(), true);
    assert.strictEqual(t.redline, 7200);
    // the VIN refused (another app's refusal): the maker code asked again in the background, VIN_TRIES at most
    const dir = tmp('twin-');
    try {
        let v = 0;
        const l2 = fakeLink({ 0x12: (k) => (k === '22 F150' ? f150(V8) : k === '22 F190' ? (v++ < 2 ? [0x7F, 0x22, 0x31] : f190('WBAJS0C51LB000001')) : null) });
        t = new TwinDme(l2, { dataDir: dir, log: quiet, vin: true });
        assert.strictEqual(await t.detect(), true);
        assert.strictEqual(t.wmi, null); assert.strictEqual(t.redline, null, 'no maker code yet');
        t.vinT -= 2001; await t.detect(); await sleep(5);
        assert.strictEqual(t.wmi, null, 'refused again');
        t.vinT -= 2001; await t.detect(); await sleep(5);
        assert.strictEqual(t.wmi, 'WBA'); assert.strictEqual(t.redline, 6500, 'the third try');
        assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'twin_dme.json'), 'utf8')).wmi, 'WBA', 'kept');
        assert.strictEqual(l2.asked.filter((k) => k === '12:22 F150').length, 1, 'the index asked once');
        // never more than VIN_TRIES a start
        const l3 = fakeLink({ 0x12: (k) => (k === '22 F150' ? f150(V8) : [0x7F, 0x22, 0x31]) });
        t = new TwinDme(l3, { log: quiet, vin: true });
        await t.detect();
        for (let i = 0; i < 10; i++) { t.vinT -= 2001; await t.detect(); await sleep(2); }
        assert.strictEqual(l3.asked.filter((k) => k === '12:22 F190').length, TwinDme.VIN_TRIES);
    } finally { rmTree(dir); }
});

test('Live Data scan (22 F1 50 to all units): another app\'s replies on the bus are not the units\' answers', async () => {
    // a real ReadOnlyDiag on a stand-in TASU: every frame goes to every app, as on the car
    const { ReadOnlyDiag } = require(path.join(KIT, 'readonly-diag'));
    let cb = null;
    const frame = (ecu, uds) => cb({ udsResponse: [0, 0, 0, 0, 0, 0, ecu, 0, 0].concat(uds), errorCode: 'NO_ERROR' });
    const signals = {
        proxy: async () => ({}), on: async (p, ev, f) => { cb = f; }, onAvailable: async (p, f) => f(true),
        call: async (p, m, req) => {
            if (req.targetAddress === 0xDF) {
                setTimeout(() => frame(0x12, f150(V8)), 20);
                setTimeout(() => frame(0x13, [0x62, 0xF4, 0x70, 0x0F, 0x15, 0xE0]), 30);    // another app's boost read of 0x13
                setTimeout(() => frame(0x13, f150(V8)), 40);
                setTimeout(() => frame(0x12, [0x62, 0xF4, 0x70, 0x0F, 0x15, 0xE0]), 50);    // and of 0x12, after its answer
                setTimeout(() => frame(0x12, [0x7F, 0x22, 0x31]), 60);                      // another app's refusal
                setTimeout(() => frame(0x18, [0x7F, 0x22, 0x31]), 70);                      // a unit that refuses: ''
            }
            return { TasuErrorEnum: 'NO_ERROR' };
        },
    };
    const link = new ReadOnlyDiag(signals, quiet);
    await link.init();
    const units = await link.discover({ idleMs: 200, maxMs: 2000 });
    assert.deepStrictEqual([...units.entries()].sort(), [[0x12, V8], [0x13, V8], [0x18, '']]);
});

test('TwinDme: a B58, a refusal, no reply, a link that throws', async () => {
    const dir = tmp('twin-');
    try {
        let t = new TwinDme(fakeLink({ 0x12: () => f150(B58) }), { dataDir: dir, log: quiet });
        assert.strictEqual(await t.detect(), false);
        assert.strictEqual(t.perBank, 0);
        t = new TwinDme(fakeLink({ 0x12: () => f150(OTHER) }), { log: quiet });
        assert.strictEqual(await t.detect(), false, 'not a V8 pair: one unit');
        // a refusal names no identifier (maybe another app's): never an answer, asked again after RETRY_MS like
        // no reply at all, and never one unit
        const refusing = fakeLink({ 0x12: () => [0x7F, 0x22, 0x31] });
        t = new TwinDme(refusing, { log: quiet });
        const again = async () => { t.triedT -= TwinDme.RETRY_MS + 1; return t.detect(); };
        assert.strictEqual(await t.detect(), null, 'refused: not known');
        for (let i = 0; i < 5; i++) assert.strictEqual(await again(), null, 'refused again: still not known');
        assert.strictEqual(t.confirmed, false); assert.strictEqual(refusing.asked.length, 6);
        // a V8 kept, asked again (the 90 days up, or its second unit quiet) while another app's DID is refused:
        // still a V8 with its redline, the file untouched
        const dir2 = tmp('twin-'), file2 = path.join(dir2, 'twin_dme.json');
        try {
            const old = { twin: true, index: V8, wmi: 'WBS', at: Date.now() - 100 * 24 * 3600 * 1000 };
            fs.writeFileSync(file2, JSON.stringify(old));
            const busy = fakeLink({ 0x12: () => [0x7F, 0x22, 0x31] });
            t = new TwinDme(busy, { dataDir: dir2, log: quiet, vin: true });
            assert.strictEqual(await t.detect(), true);
            for (let i = 0; i < 5; i++) assert.strictEqual(await again(), true, 'still a V8');
            assert.strictEqual(t.redline, 7200, 'its redline kept');
            assert.deepStrictEqual(JSON.parse(fs.readFileSync(file2, 'utf8')), old, 'the file untouched');
        } finally { rmTree(dir2); }
        const silent = fakeLink({});
        t = new TwinDme(silent, { log: quiet });
        assert.strictEqual(await t.detect(), null);
        assert.strictEqual(await t.detect(), null);
        assert.strictEqual(silent.asked.length, 1, 'no reply: not asked again within ' + TwinDme.RETRY_MS + ' ms');
        t.triedT -= TwinDme.RETRY_MS + 1;
        await t.detect();
        assert.strictEqual(silent.asked.length, 2, 'asked again after it');
        // a link not up yet: not asked, and the retry wait not used up (asked as soon as it is)
        const early = fakeLink({ 0x12: () => f150(V8) });
        early.ready = false;
        t = new TwinDme(early, { log: quiet });
        assert.strictEqual(await t.detect(), null);
        assert.strictEqual(t.known(), false);
        assert.strictEqual(early.asked.length, 0, 'not asked before the link is up');
        early.ready = true;
        assert.strictEqual(await t.detect(), true, 'asked at once when it is');
        assert.strictEqual(t.known() && t.on(), true);
        t = new TwinDme(() => { throw new Error('no link'); }, { log: quiet });
        assert.strictEqual(await t.detect(), null);
        t = new TwinDme({ physical: () => Promise.reject(new Error('transport')) }, { log: quiet });
        assert.strictEqual(await t.detect(), null);
        t = new TwinDme({ physical: () => { throw new Error('sync throw'); } }, { log: quiet });
        assert.strictEqual(await t.detect(), null);
        const both = new TwinDme(fakeLink({ 0x12: () => f150(V8) }), { log: quiet });
        const [a, b] = await Promise.all([both.detect(), both.detect()]);
        assert.ok(a === true && b === true, 'two at once share the question');
        fs.writeFileSync(path.join(dir, 'twin_dme.json'), '{not json');
        assert.strictEqual(new TwinDme(null, { dataDir: dir }).twin, null, 'a broken file: not known');
        fs.writeFileSync(path.join(dir, 'twin_dme.json'), JSON.stringify({ twin: 'yes' }));
        assert.strictEqual(new TwinDme(null, { dataDir: dir }).twin, null, 'a wrong value: not known');
    } finally { rmTree(dir); }
});

/* ---------- Redline: knock and fuel ---------- */
function redlineHook() {
    const load = Module._load;
    Module._load = function (req, parent, isMain) {
        if (req.startsWith('./kit/')) return load.call(this, path.join(KIT, req.slice(6)), parent, isMain);
        return load.call(this, req, parent, isMain);
    };
    return () => { Module._load = load; };
}
const s8 = (v) => (v < 0 ? 256 + v : v);
/** a twin flag the way the watches use it */
const twinOf = (v) => ({ twin: v, detect: () => Promise.resolve(v), known: () => typeof v === 'boolean', on: () => v === true });

test('Redline knock: the larger retard of the two banks; one unit: 0x13 never asked', async () => {
    const unhook = redlineHook();
    try {
        const KnockWatch = require(path.join(ROOT, 'apps', 'redline', 'knock'));
        const unit = (retard, flag) => (k) => (k === '22 554C' ? [0x62, 0x55, 0x4C, s8(retard)] : k === '22 4A36' ? [0x62, 0x4A, 0x36, flag] : null);
        const run = async (l, twin) => {
            const logs = [], w = new KnockWatch({ log: { info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) } }, () => l, twin === undefined ? undefined : { twin: twinOf(twin) });
            w.start(); w.stop(); await sleep(20);
            return { w, logs };
        };
        let l = fakeLink({ 0x12: unit(2, 0), 0x13: unit(8, 0) });
        let r = await run(l, true);
        assert.strictEqual(r.w.value().retard, 8 * 0.375, 'bank 2 retards more: its value');
        assert.ok(r.logs.some((m) => /retard 3\.0 deg \(bank 2\)/.test(m)), r.logs.join(' | '));
        l = fakeLink({ 0x12: unit(8, 0), 0x13: unit(2, 0) });
        r = await run(l, true);
        assert.strictEqual(r.w.value().retard, 3, 'bank 1 retards more');
        l = fakeLink({ 0x12: unit(1, 0), 0x13: unit(1, 1) });
        r = await run(l, true);
        assert.ok(r.logs.some((m) => /knock detected on bank 2/.test(m)), 'bank 2 flag: ' + r.logs.join(' | '));
        assert.ok(l.waits['13:22 554C'] <= 600 && l.waits['13:22 4A36'] <= 600, 'bank 2 asked with a short wait: ' + JSON.stringify(l.waits));
        l = fakeLink({ 0x12: unit(4, 0) });
        r = await run(l, true);
        assert.strictEqual(r.w.value().retard, 1.5, 'the second unit silent: bank 1\'s value, no failure');
        assert.strictEqual(r.w.fails, 0);
        assert.ok(asked13(l).indexOf('13:22 4A36') < 0, 'no flag asked of a second unit that gave no retard');
        l = fakeLink({ 0x12: unit(4, 0), 0x13: unit(9, 1) });
        r = await run(l, false);
        assert.strictEqual(r.w.value().retard, 1.5);
        assert.deepStrictEqual(asked13(l), [], 'one engine unit: 0x13 not asked');
        l = fakeLink({ 0x12: unit(4, 0), 0x13: unit(9, 1) });
        r = await run(l);
        assert.deepStrictEqual(asked13(l), [], 'no twin given (as before): 0x13 not asked');
        assert.ok(l.woken.indexOf(0x13) < 0, 'and not woken');
    } finally { unhook(); }
});

test('Redline fuel: both banks\' 5656 added, else OBD 5E, never one bank alone', async () => {
    const unhook = redlineHook();
    try {
        const FuelWatch = require(path.join(ROOT, 'apps', 'redline', 'fuel'));
        const K = 0.00119209 * 3.6;
        const unit = (raw5656, raw5e, raw4521) => (k) => (k === '22 5656' && raw5656 != null ? [0x62, 0x56, 0x56].concat(u16(raw5656))
            : k === '01 5E' && raw5e != null ? [0x41, 0x5E].concat(u16(raw5e)) : k === '22 4521' && raw4521 != null ? [0x62, 0x45, 0x21].concat(u16(raw4521))
                : k.slice(0, 2) === '22' ? [0x7F, 0x22, 0x31] : [0x7F, 0x01, 0x31]);
        const run = async (l, twin) => {
            const logs = [], w = new FuelWatch({ log: { info: (m) => logs.push(m), warn: (m) => logs.push('W ' + m) } }, () => l, twin === undefined ? {} : { twin: twinOf(twin) });
            w.start(); w.stop(); await sleep(20);
            return { w, logs };
        };
        const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-6;
        let l = fakeLink({ 0x12: unit(1000, 400, 50), 0x13: unit(1100, null, 50) });
        let r = await run(l, true);
        assert.ok(near(r.w.value().lph, 2100 * K), 'the sum: ' + r.w.value().lph);
        assert.ok(r.logs.some((m) => /5656 of both engine units/.test(m)), r.logs.join(' | '));
        l = fakeLink({ 0x12: unit(1000, 400, 50) });
        r = await run(l, true);
        assert.ok(near(r.w.value().lph, 20), 'bank 2 silent: the engine total (OBD 5E), not half: ' + r.w.value().lph);
        l = fakeLink({ 0x12: unit(1000, null, 50) });
        r = await run(l, true);
        assert.strictEqual(r.w.value().lph, null, 'neither: no figure (4521 is not used on a twin)');
        assert.ok(l.asked.indexOf('12:22 4521') < 0, l.asked.join());
        // not known yet whether one unit or two (the first start): no reading at all, not bank 1's as the engine's
        l = fakeLink({ 0x12: unit(1000, 400, 50), 0x13: unit(1100) });
        r = await run(l, null);
        assert.strictEqual(r.w.value().lph, null, 'unknown: nothing shown');
        assert.ok(!l.asked.some((k) => /22 5656|01 5E|22 4521/.test(k)), 'and nothing asked: ' + l.asked.join());
        assert.strictEqual(r.w.fails, 0, 'not counted as a failure');
        l = fakeLink({ 0x12: unit(1000, 400, 50), 0x13: unit(1100) });
        r = await run(l, false);
        assert.ok(near(r.w.value().lph, 1000 * K), 'one engine unit: 5656 as before');
        assert.deepStrictEqual(asked13(l), []);
        // the first start on a B58 (nothing stored): the reading comes as soon as the index answers, not a poll later
        l = fakeLink({ 0x12: (k) => (k === '22 F150' ? f150(B58) : unit(1000, 400, 50)(k)), 0x13: unit(1100) });
        const w = new FuelWatch({ log: quiet }, () => l, { twin: new TwinDme(l, { log: quiet }) });
        w.start();
        try {
            await sleep(100);
            assert.ok(near(w.value().lph, 1000 * K), 'read within 100 ms: ' + w.value().lph + ' ' + l.asked.join());
            assert.deepStrictEqual(l.asked.slice(0, 2), ['12:22 F150', '12:22 5656']);
            assert.deepStrictEqual(asked13(l), []);
        } finally { w.stop(); }
    } finally { unhook(); }
});

/* (M Vitals' and Live Data's twin-unit checks were here; those apps are no longer in this fork) */


(async () => {
    let failed = 0;
    for (const [name, fn] of cases) {
        try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); }
    }
    console.log('twin engine units: ' + cases.length + ' checks, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
})();
