// 시작하는 자리와 반경: 위치를 허락했을 때, 지도 밖일 때, 거절했을 때, 늦을 때. 그리고 방으로 나가는 글에 정확한 위치가 없는지 본다.
// js/main.js를 화면 대신 마지막 상태와 보기만 적는 A.ui와 함께 돌린다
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

// geo: getCurrentPosition을 대신할 함수. 없으면 위치 기능이 없는 기기다
function open(geo) {
  const store = new Map();
  const sent = [];
  const timers = [];
  const dev = { sent, store, last: null, act: null };
  const ctx = {
    console, JSON, Math, Date, Promise, AbortController, Uint32Array, URLSearchParams, crypto: webcrypto, performance,
    navigator: geo ? { geolocation: { getCurrentPosition: geo } } : {},
    sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    location: { hash: '', pathname: '/', search: '' }, history: { pushState() {}, replaceState() {} },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout(id) { if (timers[id - 1]) timers[id - 1].fn = null; },
    requestAnimationFrame() { return 0; }, cancelAnimationFrame() {}, addEventListener() {},
    document: { getElementById: () => ({}), addEventListener() {} }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  FILES.forEach((s) => s.runInContext(ctx));
  const A = ctx.Alley;
  A.guest = {};
  A.qr = { svg: () => '<svg></svg>' };
  A.room = { available: () => true, newCode: () => 'ABCDEF', link: () => 'x', parse: () => null,
    host: (c, cb) => { dev.host = cb; return { publish: (p) => sent.push(JSON.stringify(p)), close() {} }; } };
  A.ui = {
    init(root, act) { dev.act = act; return { sceneHost: null }; },
    update(state, view) { dev.state = state; dev.view = JSON.parse(JSON.stringify(view)); return false; },
    tick() {}, focusTitle() {}, announceTitle() {}, announce() {}, setClock() {}, screenKey: () => '', openCard() {}, closeCard() {}, inset: () => ({}), openSources() {}, scrollToReal() {}
  };
  MAIN.runInContext(ctx);
  dev.A = A;
  dev.wait = (ms) => timers.filter((t) => t.ms <= ms).forEach((t) => { const fn = t.fn; t.fn = null; if (fn) fn(); });
  dev.place = () => JSON.parse(JSON.stringify(dev.state.place));
  return dev;
}
const HERE = { coords: { latitude: 37.5437712, longitude: 127.0578934 } };
const STATION = { cx: 0, cy: 0, r: 150 };

test('허락: 100m 칸에 맞춘 자리에서 시작하고, 저장한 것과 방으로 보낸 글 어디에도 정확한 위치가 없다', () => {
  let asked = 0;
  const d = open((ok) => { asked += 1; ok(HERE); });
  assert.equal(asked, 0, '누르기 전에는 묻지 않는다');
  d.act.here();
  assert.equal(asked, 1);
  const p = d.place();
  assert.ok(p.cx % 100 === 0 && p.cy % 100 === 0 && p.r === 150, JSON.stringify(p));
  assert.notDeepEqual(p, STATION);
  assert.equal(d.view.why, d.A.copy.place.found);
  d.act.together();
  d.wait(1000);
  assert.ok(d.sent.length > 0);
  assert.deepEqual(JSON.parse(d.sent[d.sent.length - 1]).place, p);
  const all = d.sent.join() + [...d.store.values()].join() + JSON.stringify(d.view);
  for (const word of ['37.54', '127.05', 'latitude', 'longitude', 'coords']) assert.equal(all.includes(word), false, word);
});

test('지도 밖, 거절, 위치 기능 없음: 성수역에서 시작하고 까닭을 한 줄로 말한다', () => {
  const cases = [
    [(ok) => ok({ coords: { latitude: 35.1, longitude: 129.04 } }), 'outside'],
    [(ok, no) => no({ code: 1 }), 'refused'],
    [(ok, no) => no({ code: 3 }), 'late'],
    [null, 'refused']
  ];
  for (const [geo, why] of cases) {
    const d = open(geo);
    d.act.here();
    assert.deepEqual([d.place(), d.view.why], [STATION, d.A.copy.place[why]], why);
  }
});

test('늦음: 허락을 30초 안에 주면 그 자리를 쓰고, 답이 없으면 성수역에서 시작해 그 뒤에 온 위치는 쓰지 않는다', () => {
  let answer = null;
  const d = open((ok) => { answer = ok; });
  d.act.here();
  assert.equal(d.view.locating, true);
  d.act.here();
  d.wait(29999);
  assert.equal(d.view.locating, true);
  d.wait(30000);
  assert.deepEqual([d.place(), d.view.why, d.view.locating], [STATION, d.A.copy.place.late, false]);
  answer(HERE);
  assert.deepEqual(d.place(), STATION);
  // 허락 창을 오래 보다가 허락해도 내 자리로 간다
  const f = open((ok) => { answer = ok; });
  f.act.here();
  f.wait(20000);
  answer(HERE);
  assert.equal(f.view.why, f.A.copy.place.found);
  // 기다리다가 성수역을 고르면 그 뒤에 온 위치도 쓰지 않는다
  const e = open((ok) => { answer = ok; });
  e.act.here();
  e.act.station();
  answer(HERE);
  assert.deepEqual([e.place(), e.view.why, e.view.locating], [STATION, '', false]);
});

test('방에 예약이 쏟아져도 300명까지만 받고, 보낸 상태는 휴대폰이 읽을 수 있다', () => {
  const d = open(null);
  d.act.together();
  for (let i = 0; i < 1200; i += 1) d.host.onPledge('v' + (1e9 + i * 7919).toString(36) + 'abc', 'B');
  d.wait(1000);
  assert.equal(Object.keys(d.state.pledges).length, 300);
  assert.ok(d.A.alley.unpack(JSON.parse(d.sent[d.sent.length - 1])), '휴대폰이 읽는다');
  // 이미 들어온 사람은 계속 바꿀 수 있다
  d.host.onPledge('v' + (1e9).toString(36) + 'abc', 'C');
  assert.equal(d.state.pledges['v' + (1e9).toString(36) + 'abc'], 'C');
});

test('반경과 단위: 누를 때마다 한 단위, 단위만 바꾸면 그대로, 다섯 곳이 안 되면 넓히기로 돌아온다', () => {
  const d = open(null);
  d.act.bigger();
  assert.equal(d.place().r, 200);
  d.act.range(200, 100);
  assert.equal(d.place().r, 200);
  d.act.smaller();
  assert.equal(d.place().r, 100);
  d.act.smaller();
  assert.equal(d.place().r, 100, '한 단위보다 작아지지 않는다');
  d.act.range(100, 10);
  for (let i = 0; i < 5; i += 1) d.act.smaller();
  assert.equal(d.place().r, 50);
  assert.ok(d.state.shops.length < 5);
  d.act.widen();
  assert.equal(d.state.shops.length, 8);
  d.act.range(150, 50);
  d.act.edge(268);
  assert.equal(d.place().r, 250);
  for (let i = 0; i < 60; i += 1) d.act.bigger();
  const max = d.A.place.maxRadius(d.A.place.bounds(d.A.maps.seongsu));
  assert.equal(d.place().r, max);
  d.act.center(99999, 0);
  assert.ok(d.A.place.valid(d.place()));
});

test('첫 화면이 바로 예약 화면이다: 예약 한 번, 결과 한 번이면 5곳이 켜진다', () => {
  const d = open(null);
  assert.deepEqual([d.state.phase, d.state.role, d.state.shops.length, d.view.canPlace], ['pledge', 'guest', 8, true]);
  d.act.pledge('A');
  d.act.judge();
  assert.deepEqual([d.state.phase, d.state.result.open.length, d.view.canPlace], ['result', 5, false]);
});

test('예약한 뒤 범위를 바꾸면 먼저 묻고, 그대로 두면 예약이 남고, 바꾸면 새로 시작한다', () => {
  const d = open(null);
  const mine = () => d.state.pledges[d.view.visitor];
  d.act.pledge('A');
  d.act.bigger();
  assert.deepEqual([d.place().r, mine(), d.view.ask.r], [150, 'A', 200]);
  d.act.keep();
  assert.deepEqual([d.place().r, mine(), d.view.ask], [150, 'A', null]);
  d.act.center(100, 50);
  assert.ok(d.view.ask);
  d.act.move();
  assert.deepEqual([d.place().r, mine(), d.view.ask], [150, undefined, null]);
  assert.notDeepEqual(d.place(), STATION);
  // 같은 자리를 다시 고르면 묻지 않는다
  d.act.pledge('A');
  d.act.range(150, 100);
  assert.deepEqual([d.view.ask, d.view.step, mine()], [null, 100, 'A']);
});

test('다른 가게의 밤은 보기만 한다: 화면만 바뀌고 저장한 밤과 방으로 보낸 밤은 그대로다', () => {
  const d = open(null);
  d.act.pledge('A');
  d.act.judge();
  const saved = [...d.store.values()].join();
  d.act.other();
  assert.equal(d.state.result.lit, false);
  assert.equal([...d.store.values()].join(), saved);
  d.act.back();
  assert.deepEqual([d.state.result.open.length, d.view.other], [5, null]);
  // 그 밤에서 다른 단계로 가도 내 밤으로 간다
  d.act.other();
  d.act.report();
  assert.deepEqual([d.state.phase, d.state.result.lit, d.view.other], ['report', true, null]);
});

test('여러 명이 같이와 사장님: 범위는 그때부터 바뀌지 않고, 사장님이 되면 손님의 예약은 남지 않는다', () => {
  const d = open(null);
  d.act.bigger();
  d.act.together();
  assert.deepEqual([d.view.together, d.view.canPlace], [true, false]);
  d.act.bigger();
  assert.equal(d.place().r, 200);
  const e = open(null);
  e.act.bigger();
  e.act.pledge('A');
  e.act.owner();
  assert.deepEqual([e.state.phase, e.place().r, Object.keys(e.state.pledges).length], ['condition', 200, 0]);
});

test('사장님이 조건을 걸면 사장님 화면에 남고, 손님이 되어 예약하면 다섯 곳이 열린다', () => {
  const d = open();
  d.act.owner();
  assert.deepEqual([d.state.phase, d.state.role], ['condition', 'shop']);
  d.act.submit();
  assert.deepEqual([d.state.phase, d.state.role, d.view.owner], ['pledge', 'shop', true]);
  d.act.role('guest');
  d.act.pledge('A');
  d.act.judge();
  assert.equal(d.state.result.open.length, 5);
});

test('지도를 누르면 가상 가게를 다시 놓았다고 말한다', () => {
  const d = open();
  d.act.center(10, 270);
  assert.equal(d.view.why, d.A.copy.place.again);
  // 공원처럼 길에서 먼 자리는 가까운 길로 옮겼다고 함께 말한다
  d.act.center(-1600, 300);
  assert.match(d.view.why, /다시 놓았어요/);
});

test('시간표에서 결과로 바로 가면 빈 밤이 아니라 예시의 켜진 밤을 보이고, 예시라고 적는다', () => {
  const d = open();
  d.A.guest.pick = (st, view) => d.A.alley.recommend(st, view.visitor).find((x) => x.helps > 0);
  d.act.stop('result');
  assert.equal(d.state.result.open.length, 5);
  assert.equal(d.view.sample, '카페 A');
  d.act.restart();
  assert.equal(d.view.sample, '');
  assert.equal(Object.keys(d.state.pledges).length, 0);
});

test('꺼진 밤에 범위를 넓혀도 내 예약은 남는다', () => {
  const d = open();
  d.act.pledge('F');
  d.act.judge();
  assert.equal(d.state.result.lit, false);
  d.act.wider();
  assert.equal(d.state.phase, 'pledge');
  assert.deepEqual(Object.values(d.state.pledges), ['F']);
  assert.ok(d.state.shops.length > 8);
});

test('예시로 본 밤 다음에 여는 밤에는 예시 표시가 남지 않고, 지난 저녁의 예약은 들어오지 않는다', () => {
  const d = open();
  d.A.guest.pick = (st, view) => d.A.alley.recommend(st, view.visitor).find((x) => x.helps > 0);
  d.act.stop('result');
  assert.equal(d.view.sample, '카페 A');
  d.act.phase('report');
  d.act.next('same');
  assert.equal(d.view.sample, '');
  const b = open();
  b.act.together();
  b.wait(1000);
  const old = JSON.parse(b.sent[b.sent.length - 1]).ev;
  b.host.onPledge('phone-one', 'B', old);
  assert.equal(b.state.pledges['phone-one'], 'B');
  b.act.restart(true);
  b.host.onPledge('phone-two', 'B', old);
  assert.equal(b.state.pledges['phone-two'], undefined);
});
