// 가게에 온 뒤의 후기 한 번 (FACTS_RULES A12): 언제 묻는지, 한 번 누르면 남는 것, 처음부터가 지우는 것, 어떤 수도 바뀌지 않는 것
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'search', 'guest']) require('../js/' + f + '.js');
const A = globalThis.Alley;
const L = A.alley;

const night = (shop, change) => {
  let s = L.setRole(L.create(), 'guest');
  if (change) s = change(s);
  if (shop) s = L.pledge(s, 'v1', shop);
  return L.setPhase(s, 'result');
};
const guestView = (extra) => Object.assign({ visitor: 'v1', owner: false, together: false, other: null, room: { mode: 'solo' } }, extra || {});

test('후기는 내 가게가 연 밤에 가게에 왔어요를 누른 뒤에만 묻는다', () => {
  const lit = night('A');
  assert.ok(lit.result.lit && lit.result.open.includes('A'));
  const left = L.setVisit(lit, 'v1', 'left');
  const here = L.setVisit(left, 'v1', 'here');
  assert.equal(A.guest.canReview(lit, guestView()), false, '결과만 본 때');
  assert.equal(A.guest.canReview(left, guestView()), false, '지금 가요만 누른 때');
  assert.equal(A.guest.canReview(here, guestView()), true, '가게에 온 뒤');
  // 사장님 화면, 방의 노트북, 방에 들어온 휴대폰, 다른 가게에 예약했다면? 을 보는 동안에는 묻지 않는다
  assert.equal(A.guest.canReview(here, guestView({ owner: true })), false);
  assert.equal(A.guest.canReview(L.setRole(here, 'shop'), guestView()), false);
  assert.equal(A.guest.canReview(here, guestView({ together: true })), false);
  assert.equal(A.guest.canReview(here, guestView({ room: { mode: 'guest' } })), false);
  assert.equal(A.guest.canReview(here, guestView({ other: { id: 'D' } })), false);
  // 다음 날 보고서에서는 묻지 않는다
  assert.equal(A.guest.canReview(L.setPhase(here, 'report'), guestView()), false);
});

test('가게가 열지 않은 밤에는 가게에 올 수 없고 후기도 묻지 않는다', () => {
  const off = night('D');
  assert.equal(off.result.lit, false);
  const tried = L.setVisit(L.setVisit(off, 'v1', 'left'), 'v1', 'here');
  assert.equal(A.guest.canReview(tried, guestView()), false);
  // 내 가게만 빠지고 이웃이 연 밤
  const shut = night('G', (x) => L.pledge(x, 'v2', 'A'));
  assert.equal(shut.result.open.includes('G'), false);
  assert.equal(A.guest.canReview(L.setVisit(L.setVisit(shut, 'v1', 'left'), 'v1', 'here'), guestView()), false);
});

test('후기의 말은 A12 그대로이고, 누가 쓰는지의 한 줄은 FACTS_RULES의 문장이다', () => {
  const c = A.copy.review;
  assert.equal(c.ask, '어땠어요?');
  assert.deepEqual(c.answers.map((x) => x.text), ['좋았어요', '보통이에요', '아쉬웠어요']);
  assert.equal(c.done, '후기를 남겼어요');
  assert.equal(c.who, '후기는 예약하고 다녀간 손님만 쓸 수 있어요.');
  // 순서 설명(A12)에도 같은 문장이 있다
  assert.ok(JSON.stringify(A.copy.search).includes(c.who));
});

// js/main.js를 화면 대신 마지막 보기만 적는 A.ui와 함께 돌린다 (tests/search.test.js와 같은 방법)
function runMain(shared) {
  const vm = require('node:vm');
  const { webcrypto } = require('node:crypto');
  const code = (f) => new vm.Script(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
  const store = shared || new Map();
  const dev = {};
  const ctx = {
    console, JSON, Math, Date, Promise, AbortController, Uint32Array, URLSearchParams, crypto: webcrypto, performance, navigator: {},
    sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    location: { hash: '', pathname: '/', search: '' }, history: { pushState() {}, replaceState() {} },
    setTimeout() { return 0; }, clearTimeout() {}, requestAnimationFrame() { return 0; }, cancelAnimationFrame() {}, addEventListener() {},
    document: { getElementById: () => ({}), addEventListener() {} }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  ['js/brand.js', 'js/copy.js', 'js/engine.js', 'js/suggest.js', 'js/place.js', 'js/alley.js', 'js/decide.js', 'data/map/seongsu.js', 'js/search.js', 'js/guest.js'].forEach((f) => code(f).runInContext(ctx));
  const B = ctx.Alley;
  B.ui = {
    init(root, act) { dev.act = act; return { sceneHost: null }; },
    update(state, view) { dev.state = state; dev.view = JSON.parse(JSON.stringify(view)); return false; },
    tick() {}, focusTitle() {}, announceTitle() {}, announce() {}, setClock() {}, openCard() {}, closeCard() {}, inset: () => ({}), openSources() {}, scrollToReal() {}
  };
  code('js/main.js').runInContext(ctx);
  dev.A = B;
  return dev;
}

// 이 밤의 수: 상태 전체, 가게마다의 예약과 온 손님, 후기 수와 별점(가상), 보고서의 수
function numbers(d) {
  const B = d.A;
  const s = d.state;
  return JSON.stringify({
    state: s,
    night: B.alley.night(s),
    rows: B.alley.recommend(s, d.view.visitor).map((x) => [x.id, x.count, x.m]),
    reviews: B.place.REVIEWS
  });
}

test('한 번 누르면 답이 남고 더는 받지 않는다. 어떤 수도 바뀌지 않는다. 처음부터가 지운다', () => {
  const d = runMain();
  d.act.pledge('A');
  d.act.judge();
  assert.equal(d.state.phase, 'result');
  // 가게에 오기 전에는 받지 않는다
  d.act.review('good');
  assert.equal(d.view.reviewed, '');
  d.act.visit('left');
  d.act.visit('here');
  assert.equal(JSON.stringify(d.state.visit), JSON.stringify({ id: 'A', step: 'here' }));
  assert.equal(d.view.reviewed, '');
  const before = numbers(d);
  // 없는 답은 받지 않는다
  d.act.review('5');
  assert.equal(d.view.reviewed, '');
  d.act.review('good');
  assert.equal(d.view.reviewed, 'good');
  assert.equal(numbers(d), before, '후기는 어떤 수도 바꾸지 않는다');
  // 한 번만: 두 번째 누름은 받지 않는다
  d.act.review('meh');
  assert.equal(d.view.reviewed, 'good');
  // 보고서로 가도 수는 그대로이고, 보고서에서는 묻지 않는다
  d.act.report();
  assert.equal(d.state.phase, 'report');
  // 처음부터(발표의 1 키)가 지운다
  d.act.restart();
  assert.equal(d.view.reviewed, '');
  assert.equal(d.view.review, null);
  // 새 저녁에 같은 가게에 다시 와도 지난 답은 붙지 않는다
  d.act.pledge('A');
  d.act.judge();
  d.act.visit('left');
  d.act.visit('here');
  assert.equal(d.view.reviewed, '');
});

test('사장님으로 본 밤과 가게가 열지 않은 밤에는 후기를 받지 않는다', () => {
  const d = runMain();
  d.act.pledge('D');
  d.act.judge();
  assert.equal(d.state.result.lit, false);
  d.act.visit('left');
  d.act.visit('here');
  d.act.review('good');
  assert.equal(d.view.reviewed, '');
  assert.equal(d.view.review, null);
});

test('화면: 후기 줄은 결과 화면에 있고, 세 답의 단추는 data-k가 있고 줄의 예약 단추 클래스(btn-row)를 쓰지 않는다', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/ui.js'), 'utf8');
  assert.match(src, /'data-k': 'review-' \+ x\.id/);
  assert.match(src, /class: 'btn btn-soft review-opt'/);
  assert.ok(!/review-opt[^']*btn-row/.test(src));
  assert.match(src, /trip, review, status\.el/);
  const css = fs.readFileSync(path.join(ROOT, 'css/panel.css'), 'utf8');
  assert.match(css, /\.review-opt \{[^}]*min-height: var\(--tap\)/);
  assert.ok(!/transition:\s*all/.test(css));
});

test('새로 고침해도 같은 저녁에는 다시 묻지 않는다. 처음부터 뒤에는 남지 않는다', () => {
  const store = new Map();
  const d = runMain(store);
  d.act.pledge('A');
  d.act.judge();
  d.act.visit('left');
  d.act.visit('here');
  const before = numbers(d);
  d.act.review('ok');
  assert.equal(d.view.reviewed, 'ok');
  // 같은 탭에서 새로 고침: 답이 그대로 남고, 다시 받지 않는다
  const again = runMain(store);
  assert.equal(again.state.phase, 'result');
  assert.equal(again.view.reviewed, 'ok');
  again.act.review('meh');
  assert.equal(again.view.reviewed, 'ok');
  // 되살린 상태는 키 순서만 다를 수 있어 값으로 견준다
  assert.deepEqual(JSON.parse(numbers(again)), JSON.parse(before), '되살린 답도 어떤 수도 바꾸지 않는다');
  // 처음부터 뒤에 새로 고치면 답이 없다
  again.act.restart();
  const fresh = runMain(store);
  assert.equal(fresh.view.reviewed, '');
  assert.equal(fresh.view.review, null);
});
