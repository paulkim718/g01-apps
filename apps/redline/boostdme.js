'use strict';
/**
 * Part of Redline's experimental features; README.md in this folder has the whole picture.
 *
 * Boost from the engine unit (DME, 0x12), for the HUD's boost readout, on the gearbox reader's read-only link.
 * The same candidates as Car Vitals (apps/car_vitals/app.json config.dme.boost); the first that answers with a
 * plausible absolute pressure wins (DidReader remembers it), all in kPa absolute:
 *   UDS 22 F470  OBD PID 0x70 boost pressure sensor A, actual (bytes 3-4), u16 x 1/32 kPa
 *   UDS 22 F487  OBD PID 0x87 intake manifold absolute pressure sensor A (bytes 1-2), u16 x 1/32 kPa
 *   UDS 22 F40B  OBD PID 0x0B intake manifold absolute pressure, u8 kPa (tops out at 255 kPa, about 1.5 bar boost)
 *   OBD 01 0B    the same PID 0x0B with OBD service 01 (engine units that refuse F4xx with NRC 31)
 * Boost = absolute minus the outside air pressure (PID 0x33: 22 F433, else 01 33; read again once a minute,
 * 101.3 kPa until it answers), in bar. Read every POLL_MS while start()ed (the HUD's boost readout on, the
 * engine running, the source set to the engine unit or Auto). Never throws; value() is the boost in bar while
 * the last reading is fresh (STALE_MS), else null. Not answering 3 times: asked once a minute.
 * A V8 with two engine units: bank 1's (0x12) only; Car Vitals shows bank 2's as well.
 */
const { DidReader } = require('./kit/dids');

const POLL_MS = 250, STALE_MS = 1500, FAIL_RETRY_MS = 60000, BARO_MS = 60000;
const BARO_DEFAULT = 101.3;

const BOOST = [
    { ecu: 0x12, did: 'F470', bytes: 2, at: 3, factor: 0.03125, offset: 0, min: 20, max: 600 },
    { ecu: 0x12, did: 'F487', bytes: 2, at: 1, factor: 0.03125, offset: 0, min: 20, max: 600 },
    { ecu: 0x12, did: 'F40B', bytes: 1, at: 0, factor: 1, offset: 0, min: 20, max: 255 },
    { ecu: 0x12, obd: '0B', bytes: 1, at: 0, factor: 1, offset: 0, min: 20, max: 255 },
];
const BARO = [
    { ecu: 0x12, did: 'F433', bytes: 1, at: 0, factor: 1, offset: 0, min: 50, max: 115 },
    { ecu: 0x12, obd: '33', bytes: 1, at: 0, factor: 1, offset: 0, min: 50, max: 115 },
];

class BoostWatch {
    /** linkOf: () => a ReadOnlyDiag (the gearbox reader's, shared). */
    constructor(ctx, linkOf) {
        this.log = ctx.log; this.linkOf = linkOf;
        this.rd = null; this.timer = null; this.busy = false;
        this.bar = null; this.t = 0; this.fails = 0; this.triedT = 0;
        this.baro = BARO_DEFAULT; this.baroT = 0; this.src = '';
    }

    start() {
        if (this.timer) return;
        try {
            if (!this.rd) this.rd = new DidReader(this.linkOf(), { ecu: 0x12 });
            this._wake();             // a new start (the engine on again): asked even if the link gave up on it
            this.timer = setInterval(() => this._poll(), POLL_MS);
            this._poll();
        } catch (e) { this.log.warn('boost: ' + (e && e.message || e)); }
    }

    stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

    /** The link stops asking a unit after 5 misses in a row (other readers count too) until it is woken. */
    _wake() {
        const l = this.rd && this.rd.diag;
        if (l && typeof l.wake === 'function') { try { l.wake(0x12); } catch (e) { /* never */ } }
    }

    /** Outside air pressure (kPa), once a minute; the last one (or 101.3) kept when it doesn't answer. */
    async _freshBaro() {
        if (this.baroT && Date.now() - this.baroT < BARO_MS) return;
        this.baroT = Date.now();
        const b = await this.rd.value('baro', BARO);
        if (b !== null) this.baro = b;
    }

    _poll() {
        if (this.busy || !this.rd) return;
        // the shared link not up yet: not a failed read
        const link = this.rd.diag;
        if (link && (link.ready === false || link.available === false)) return;
        if (this.fails >= 3) {
            if (Date.now() - this.triedT < FAIL_RETRY_MS) return;     // not answering: once a minute,
            this._wake();                                               // and that try really asks it
        }
        this.busy = true;
        Promise.resolve().then(async () => {
            await this._freshBaro();
            return this.rd.value('boost', BOOST);
        }).then((kpa) => {
            const now = Date.now();
            this.triedT = now;
            if (kpa === null) {
                if (++this.fails === 3) this.log.info('boost: the engine unit gives no boost pressure (F470, F487, F40B, OBD 0B)');
                return;
            }
            this.fails = 0;
            const src = DidReader.label(BOOST[this.rd.pick.boost || 0]);
            if (src !== this.src) {
                this.src = src;
                this.log.info('boost: read from the engine unit (' + src + '), ' + kpa.toFixed(1) + ' kPa absolute, outside ' + this.baro.toFixed(1) + ' kPa');
            }
            this.bar = (kpa - this.baro) / 100;
            this.t = now;
        }).catch((e) => { this.triedT = Date.now(); this.fails++; this.log.warn('boost: ' + (e && e.message || e)); })
            .then(() => { this.busy = false; });
    }

    /** Whether the engine unit has given a boost pressure this run. */
    worked() { return this.src !== ''; }

    /** Boost in bar above the outside air pressure (negative under vacuum) while fresh, else null. */
    value() { return this.bar !== null && Date.now() - this.t <= STALE_MS ? this.bar : null; }
}

module.exports = BoostWatch;
module.exports.BoostWatch = BoostWatch;
module.exports.BOOST = BOOST;
module.exports.BARO = BARO;
module.exports.POLL_MS = POLL_MS;
module.exports.STALE_MS = STALE_MS;
