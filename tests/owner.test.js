// 사장님의 꺼진 밤에서 '손님 한 명이 더 예약했다면?': 내 가게에 한 명을 더한 밤이 5곳을 켜고, 거기서 다음 날 보고서로 간다.
// js/main.js를 화면 대신 마지막 상태와 보기만 적는 A.ui와 함께 돌린다 (start.test.js와 같은 틀)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const code = (f) => new vm.Script(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
const FILES = ['js/brand.js', 'js/copy.js', 'js/engine.js', 'js/suggest.js', 'js/place.js', 'js/alley.js', 'js/decide.js', 'data/map/seongsu.js'].map(code);
const MAIN = code('js/main.js');

function open() {
  const store = new Map();
  const dev = { act: null };
  const ctx = {
    console, JSON, Math, Date, Promise, AbortController, Uint32Array, URLSearchParams, crypto: webcrypto, performance,
    navigator: {},
    sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    location: { hash: '', pathname: '/', search: '' }, history: { pushState() {}, replaceState() {} },
    setTimeout() { return 0; }, clearTimeout() {},
    requestAnimationFrame() { return 0; }, cancelAnimationFrame() {}, addEventListener() {},
    document: { getElementById: () => ({}), addEventListener() {} }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  FILES.forEach((s) => s.runInContext(ctx));
  const A = ctx.Alley;
  A.guest = { pick: () => null };
  A.qr = { svg: () => '<svg></svg>' };
  A.room = { available: () => false, newCode: () => 'ABCDEF', link: () => 'x', parse: () => null };
  A.ui = {
    init(root, act) { dev.act = act; return { sceneHost: null }; },
    update(state, view) { dev.state = state; dev.view = view; return false; },
    tick() {}, focusTitle() {}, announceTitle() {}, announce() {}, setClock() {}, screenKey: () => '', openCard() {}, closeCard() {}, inset: () => ({}), openSources() {}, scrollToReal() {}
  };
  MAIN.runInContext(ctx);
  dev.A = A;
  return dev;
}
const total = (A, st) => Object.values(A.alley.counts(st)).reduce((a, b) => a + b, 0);

test('사장님의 꺼진 밤: 한 명 더 예약한 밤은 71건으로 5곳이 열고, 그 밤의 다음 날 보고서로 간다', () => {
  const d = open();
  d.act.owner();
  assert.equal(d.state.phase, 'condition');
  d.act.submit();
  d.act.judge();
  assert.equal(d.state.phase, 'result');
  assert.equal(d.view.owner, true);
  assert.equal(d.state.result.lit, false);
  assert.equal(d.state.result.open.length, 0);
  assert.equal(total(d.A, d.state), 70);
  const mine = d.state.shops.find((s) => s.mine);
  assert.equal(d.A.alley.label(mine), '카페 A');

  d.act.more();
  assert.equal(d.view.other.more, true);
  assert.equal(d.view.other.id, mine.id);
  const what = d.view.other.state;
  assert.equal(what.result.lit, true);
  assert.equal(what.result.open.length, 5);
  assert.ok(what.result.open.indexOf(mine.id) >= 0, '내 가게도 연다');
  assert.equal(total(d.A, what), 71);
  // 화면은 한 명 더 예약한 밤을 그린다 (지금 밤은 그대로이고, 돌아가기는 다음 시험이 본다)
  assert.equal(d.state, what);

  d.act.moreReport();
  assert.equal(d.view.other, null);
  assert.equal(d.state.phase, 'report');
  assert.equal(d.state.result.lit, true);
  assert.equal(d.state.result.open.length, 5);
  assert.equal(total(d.A, d.state), 71);
});

test('한 명 더 보기: 지금 밤으로 돌아가면 꺼진 밤 그대로이고, 손님이나 켜진 밤에서는 아무것도 하지 않는다', () => {
  const d = open();
  d.act.owner();
  d.act.submit();
  d.act.judge();
  d.act.more();
  d.act.back();
  assert.equal(d.view.other, null);
  assert.equal(d.state.phase, 'result');
  assert.equal(d.state.result.lit, false);
  assert.equal(total(d.A, d.state), 70);

  // 켜진 밤에는 한 명 더 볼 밤이 없다
  const lit = d.A.alley.oneMore(d.A.alley.setPhase(d.A.alley.setPhase(d.state, 'pledge'), 'result'));
  assert.equal(lit && lit.state.result.lit, true);
  assert.equal(d.A.alley.oneMore(lit.state), null);

  // 손님으로 본 결과에서는 부르지 않는다 (사장님의 길만)
  const g = open();
  g.act.judge();
  if (g.state && g.state.phase === 'result') {
    g.act.more();
    assert.equal(g.view.other, null);
  }
});

test('결과 화면과 한 명 더 장면의 글은 copy.js에 있고 해요체다', () => {
  const c = require('../js/copy.js');
  assert.equal(c.result.more, '손님 한 명이 더 예약했다면?');
  assert.match(c.other.moreEyebrow, /^가상 · /);
  assert.equal(c.other.moreTitle(5), '한 명이 더 예약했다면 5곳이 열어요');
  assert.match(c.other.moreBody('카페 A'), /요\.$/);
});
