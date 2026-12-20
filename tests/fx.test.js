// fx (FACTS_ADD A17): the shop picture tells the state of the shop. Only shops that open tonight burn.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'fx']) require('../js/' + f + '.js');
const A = globalThis.Alley;
const F = A.fx;
const L = A.alley;
const ROOT = path.join(__dirname, '..');

test('before the result: warm from half of the number, else off', () => {
  assert.equal(F.stateOf(0, 10, null, 'a'), 'off');
  assert.equal(F.stateOf(4, 10, null, 'a'), 'off');
  assert.equal(F.stateOf(5, 10, null, 'a'), 'warm');
  assert.equal(F.stateOf(10, 10, null, 'a'), 'warm');
  assert.equal(F.stateOf(2, 5, null, 'a'), 'off');
  assert.equal(F.stateOf(3, 6, null, 'a'), 'warm');
});

test('after the result: on only when the result opens the shop', () => {
  const res = { open: ['a', 'b'], off: { c: {} } };
  assert.equal(F.stateOf(0, 10, res, 'a'), 'on');
  assert.equal(F.stateOf(10, 10, res, 'c'), 'off');
  assert.equal(F.stateOf(10, 10, { open: [], off: {} }, 'a'), 'off');
});

test('the demo: one more at 카페 A lights five pictures, at another shop none', () => {
  const st = L.create();
  const res = L.judge(st);
  assert.equal(st.shops.filter((s) => F.stateOf(0, s.m, res, s.id) === 'on').length, res.open.length);
  assert.equal(res.open.length, 0);
});

test('every trade key of the app has a picture and a spoken name', () => {
  const trades = new Set(L.create().shops.map((s) => s.trade));
  trades.forEach((t) => assert.ok(F.KINDS.includes(t), t));
  F.KINDS.forEach((k) => assert.ok(typeof A.copy.fx[k] === 'string' && A.copy.fx[k].length > 0, k));
});

test('share and ignite timing', () => {
  assert.equal(F.shareOf(9, 10), 0.9);
  assert.equal(F.shareOf(12, 10), 1);
  assert.equal(F.shareOf(1, 0), 0);
  assert.deepEqual([0, 1, 4].map(F.igniteDelay), [0, 60, 240]);
});

test('css moves only transform and opacity and has a reduced-motion rule', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'fx.css'), 'utf8');
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  const frames = css.match(/@keyframes[^{]+\{([\s\S]*?\}\s*)\}/g) || [];
  assert.ok(frames.length >= 4);
  frames.forEach((f) => {
    const props = [...f.replace(/@keyframes[^{]+\{/, '').matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    props.forEach((p) => assert.ok(p === 'transform' || p === 'opacity', p));
  });
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,6}\b|gradient|rgba?\(|hsla?\(/);
  // the colours of the pictures are defined once, as --fx-* custom properties, and nowhere else
  css.split('\n').filter((l) => /oklch\(/.test(l)).forEach((l) => assert.match(l, /^\s*--fx-[a-z]+:\s*oklch\([^)]*\);\s*$/, l));
});

test('the eight shops have their own picture; every other shop the picture of its kind', () => {
  const base = L.create().shops.filter((s) => /^[A-H]$/.test(String(s.id)));
  assert.equal(base.length, 8);
  base.forEach((s) => {
    const sub = F.subjectOf(s.trade, s.id);
    assert.equal(sub.shop, String(s.id));
    assert.equal(sub.kind, s.trade);
    assert.ok(typeof A.copy.fx[s.id] === 'string' && /그림$/.test(A.copy.fx[s.id]), s.id);
  });
  const draws = new Set(base.map((s) => F.subjectOf(s.trade, s.id).draw));
  assert.equal(draws.size, 8);
  // an unknown id, no id, or an own shop whose kind was changed: the picture of the kind
  assert.deepEqual(F.subjectOf('food', 'J'), { kind: 'food', draw: 'food', shop: null });
  assert.deepEqual(F.subjectOf('cafe'), { kind: 'cafe', draw: 'cafe', shop: null });
  assert.deepEqual(F.subjectOf('food', 'A'), { kind: 'food', draw: 'food', shop: null });
  assert.equal(F.subjectOf('nope', 'Z').kind, 'cafe');
  Object.keys(F.SHOPS).forEach((id) => assert.ok(F.KINDS.includes(F.SHOPS[id].kind), id));
});

test('the meter tip: hot one short of the number, full at it, a burst only when it is reached', () => {
  assert.equal(F.heatOf(9, 10), 'hot');
  assert.equal(F.heatOf(10, 10), 'full');
  assert.equal(F.heatOf(11, 10), 'full');
  assert.equal(F.heatOf(8, 10), 'low');
  assert.equal(F.heatOf(0, 1), 'low');
  assert.equal(F.reached(9, 10, 10), true);
  assert.equal(F.reached(undefined, 10, 10), false);
  assert.equal(F.reached(10, 11, 10), false);
  assert.equal(F.reached(5, 9, 10), false);
});

test('every moving part of the pictures has its own period between 1.1 and 2.4 s', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'fx.js'), 'utf8');
  const block = src.slice(src.indexOf('const P = {'), src.indexOf('};', src.indexOf('const P = {')));
  const periods = [...block.matchAll(/\[(\d+(?:\.\d+)?),\s*-?\d/g)].map((m) => Number(m[1]));
  assert.ok(periods.length >= 10);
  periods.forEach((p) => assert.ok(p >= 1.1 && p <= 2.4, String(p)));
});
