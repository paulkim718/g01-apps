'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '../..');
const stage = path.join(root, 'dist/redline');
// The offline stage contains real app/runtime code and font data, never a fake SDK.
const built = spawnSync(process.env.MGU_TEST_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
    [path.join(__dirname, 'build.py'), '--language', 'ko', '--preview-only', 'redline'], { encoding: 'utf8' });
assert.strictEqual(built.status, 0, built.stderr);
const kit = path.join(stage, 'source/javascript/kit');
const { t, plural } = require(path.join(kit, 'i18n'));
const fonts = require(path.join(kit, 'fonts'));
assert.strictEqual(t('SPEED'), '속도');
assert.strictEqual(t('OIL COLD  ·  GO EASY'), '냉간 · 저부하 주행');
assert.strictEqual(t('rpm'), 'rpm');
assert.strictEqual(t('12 300 km'), '12 300 km');
// Whole battery headings must win over generic words such as charge/range.
for (const [english, korean] of [
    ['State of charge', '충전 상태'], ['STATE OF CHARGE', '충전 상태'],
    ['Voltage', '전압'], ['CAPACITY', '용량'], ['ORIGINAL', '초기 용량'],
    ['EARLIER', '이전 기록'], ['VOLTAGE RANGE', '전압 범위'],
    ['VOLTAGE, LAST 2 MIN', '전압, 최근 2분'], ['low', '낮음'], ['resting', '휴지 상태'],
    ['voltage says: alternator charging', '전압 기준: 발전기 충전 중'],
    ['voltage says: resting', '전압 기준: 휴지 상태'],
    ['~70 of 90 Ah', '~70 / 90 Ah'], ['~70.5 of 90.0 Ah', '~70.5 / 90.0 Ah'],
]) assert.strictEqual(t(english), korean, english);
assert.strictEqual(t('14.60 V'), '14.60 V');
assert.strictEqual(t('90 Ah'), '90 Ah');
assert.strictEqual(t('Range'), '주행거리'); // voltage range must not change driving range
assert.strictEqual(t('CURRENT'), '전류');
assert.strictEqual(t('Current'), '현재');
assert.strictEqual(t('normal'), '정상');
assert.strictEqual(t('Normal'), '보통');
assert.strictEqual(plural(1, 'month', 'months'), '개월');
assert.strictEqual(plural(12, 'month', 'months'), '개월');
assert.strictEqual(fonts.get('bold', 30, '엔진오일').family, 'korean');
assert.strictEqual(fonts.get('num', 96, '1234').family, 'num');
const f = fonts.get('label', 30, '2027년 9월');
assert(Array.from('2027년 9월').every((ch) => f.glyphs[ch.codePointAt(0)]));

// (the Service app's own date wording was checked here; Service is no longer in this fork)

const { Canvas } = require(path.join(kit, 'canvas'));
const { Recorder, play, atlasList } = require(path.join(kit, 'record'));
for (const opt of [{}, { align: 'center', spacing: 1 }, { align: 'right', font: 'bold' }]) {
    const text = '엔진오일 2027년 9월', cv = new Canvas(600, 100), rec = new Recorder(600, 100);
    const w = cv.text(text, 300, 60, 28, '#fff', opt);
    assert(Math.abs(rec.text(text, 300, 60, 28, '#fff', opt) - w) < 0.001);
    assert(Math.abs(rec.textWidth(text, 28, opt) - cv.textWidth(text, 28, opt)) < 0.001);
    const output = new Canvas(600, 100);
    play(rec, output);
    assert(output.png().length > 1000, 'recorded Korean text must rasterise');
}
assert(atlasList.some((a) => a.f.family === 'korean'));
console.log('PASS: Korean units, plurals, software and GPU command text');
