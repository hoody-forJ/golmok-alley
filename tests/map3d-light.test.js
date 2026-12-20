// 밤의 불: 문 연 가게만 빛나고(가게 앞 통유리 한 줄과 바닥의 부드러운 웅덩이 하나), 닫힌 가게와 낮에는 불이 없다.
// 3D(js/scene3d.js)와 평면 지도(js/city.js)를 브라우저 없이 본다. 공원의 나무도 여기서 본다.
const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.Alley = globalThis.Alley || {};
const S = require('../js/scene3d.js');
const C = require('../js/city.js');
require('../data/map/seongsu.js');
const MAP = globalThis.Alley.maps.seongsu;

test('단계마다의 불: 20시 30분 결과에만 밤이고, 다른 단계에서는 가게 불이 켜지지 않는다', () => {
  const night = (phase) => S.LIGHT[S.lightOf(phase)].night;
  assert.equal(night('result'), 1);
  ['intro', 'condition', 'pledge', 'report'].forEach((p) => assert.equal(night(p), 0, p));
  ['intro', 'condition', 'pledge', 'report'].forEach((p) => {
    const g = S.glowOf(1, night(p));
    assert.deepEqual([g.light, g.pool, g.glass, g.on], [0, 0, 0, false], p + ': 문 연 가게도 낮에는 불이 없다');
  });
});

test('닫힌 가게는 밤에도 불이 없고, 문 연 가게만 등과 웅덩이와 통유리가 켜진다', () => {
  const closed = S.glowOf(0, 1);
  assert.deepEqual([closed.light, closed.pool, closed.glass, closed.on], [0, 0, 0, false]);
  const open = S.glowOf(1, 1);
  assert.ok(open.on && open.light > 0 && open.pool > 0 && open.glass === 1);
  // 켜지는 동안(0~1)과 빛이 바뀌는 동안에는 그 사이 값이고, 1을 넘지 않는다
  const half = S.glowOf(0.5, 1);
  assert.ok(half.light > 0 && half.light < open.light);
  assert.equal(S.glowOf(3, 2).k, 1);
});

test('바닥의 웅덩이는 가운데가 가장 밝고 끝에서 부드럽게 0이 된다(굳은 테두리가 없다)', () => {
  assert.equal(S.poolAt(0), 1);
  assert.equal(S.poolAt(1), 0);
  assert.equal(S.poolAt(1.2), 0);
  let prev = 1;
  let jump = 0;
  for (let i = 1; i <= 200; i += 1) {
    const v = S.poolAt(i / 200);
    assert.ok(v <= prev + 1e-12, '바깥으로 갈수록 어두워진다');
    jump = Math.max(jump, prev - v);
    prev = v;
  }
  assert.ok(jump < 0.02, '한 걸음에 크게 꺾이는 곳이 없다: ' + jump);
  assert.ok(S.poolAt(0.95) < 0.005, '가장자리 바로 앞은 거의 0이다');
  // 평면 지도도 같은 곡선을 쓴다
  for (let i = 0; i <= 20; i += 1) assert.ok(Math.abs(S.poolAt(i / 20) - C.poolAt(i / 20)) < 1e-9);
});

test('웅덩이는 전의 지름 34m 원보다 세 배 이상 넓고, 벽을 따라 길다', () => {
  const before = Math.PI * 17 * 17;
  const now = Math.PI * (S.POOL.along / 2) * (S.POOL.across / 2);
  assert.ok(now / before >= 3, (now / before).toFixed(2));
  assert.ok(S.POOL.along > S.POOL.across);
  assert.deepEqual([C.POOL.along, C.POOL.across], [S.POOL.along, S.POOL.across], '평면 지도와 같은 크기');
});

test('가게 앞 통유리는 벽 위의 끊기지 않은 한 줄이다: 문을 가운데로, 길이는 16m까지, 벽 끝에서 조금 떨어진다', () => {
  assert.equal(S.SHOP, 16);
  const mid = S.bandOn(40, 0.5);
  assert.ok(Math.abs((mid.t0 + mid.t1) / 2 - 0.5) < 1e-9);
  assert.ok(Math.abs((mid.t1 - mid.t0) * 40 - 16) < 1e-9);
  const edge = S.bandOn(40, 0.01);
  assert.ok(edge.t0 > 0 && Math.abs((edge.t1 - edge.t0) * 40 - 16) < 1e-9, '문이 벽 끝에 있어도 벽 안에 들어온다');
  const short = S.bandOn(6, 0.5);
  assert.ok(short.t0 > 0 && short.t1 < 1);
  assert.equal(S.bandOn(1.5, 0.5), null, '아주 짧은 벽에는 두지 않는다');
});

test('공원의 나무: 공원 안에만, 모일 만큼 넓은 공원에만 심는다. 크기는 하나이고 땅에 서 있다', () => {
  const box = { x0: -1000, z0: -1000, x1: 1000, z1: 1000 };
  assert.deepEqual(S.treesIn([], box), []);
  // 작은 공원(10m 네모)에는 한 그루도 심지 않는다
  assert.deepEqual(S.treesIn([[0, 0, 10, 0, 10, 10, 0, 10]], box), []);
  // 넓은 공원(120m 네모)에는 심고, 잎까지 모두 공원 안에 있다
  const big = S.treesIn([[0, 0, 120, 0, 120, 120, 0, 120]], box);
  assert.ok(big.length >= S.TREE.grove);
  big.forEach((t) => assert.ok(t.x - S.TREE.r >= 0 && t.x + S.TREE.r <= 120 && t.z - S.TREE.r >= 0 && t.z + S.TREE.r <= 120));
  // 상자 밖의 공원은 건너뛴다
  assert.deepEqual(S.treesIn([[2000, 2000, 2200, 2000, 2200, 2200, 2000, 2200]], box), []);
  // 실제 지도: 공원 밖에는 없다
  const real = S.treesIn(MAP.green, box);
  assert.ok(real.length > 0);
  assert.ok(S.TREE.r < 3 && S.TREE.trunk > 0, '낮은 모형 나무');
});

// 그림판을 흉내 내어 무엇을 칠했는지 적는다
function fakeCanvas() {
  const log = { fills: [], gradients: 0, lighter: 0 };
  let style = '';
  const ctx = {
    set fillStyle(v) { style = v; }, get fillStyle() { return style; },
    set globalCompositeOperation(v) { if (v === 'lighter') log.lighter += 1; },
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, arc() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    fill() { log.fills.push(typeof style === 'string' ? style : 'gradient'); },
    createRadialGradient() { log.gradients += 1; return { addColorStop() {} }; }
  };
  return { ctx, log };
}
const NIGHT = { ground: '#16181C', roof: '#2A2D33', wall: '#1B1D22', night: 1 };
const DAY = { ground: '#E6E0D5', roof: '#FAF7F1', wall: '#D8CFC1', night: 0 };
const VIEW = { x0: -300, y0: -300, x1: 300, y1: 300 };
const list = C.prepare(MAP.bld, MAP.st);
// 문 연 가게 다섯 곳: 역 가까운 가게 자리들
const lamps = MAP.spots.slice(0, 5).map(([x, y]) => ({ x, y }));
const warm = (f) => f === '#FFC27A' || /^rgba\(255,177,90/.test(f);

test('평면 지도: 문 연 가게마다 웅덩이 하나, 통유리는 많아야 한 줄. 위층의 창(점선 띠)은 없다', () => {
  const { ctx, log } = fakeCanvas();
  C.draw(ctx, list, VIEW, 3, lamps, NIGHT);
  assert.equal(log.gradients, lamps.length, '웅덩이는 가게마다 하나');
  assert.equal(log.fills.filter((f) => f === 'gradient').length, lamps.length);
  const bands = log.fills.filter((f) => f === '#FFC27A').length;
  assert.ok(bands >= 1 && bands <= lamps.length, '통유리: ' + bands);
  assert.equal(log.fills.filter((f) => /^rgba\(255,177,90/.test(f)).length, 0, '창마다 칠한 불이 없다');
  const plan = C.lights(list, lamps);
  assert.equal(plan.length, lamps.length);
  plan.forEach((l) => { if (l.band) assert.ok(l.band.t1 - l.band.t0 > 0 && l.band.t0 >= 0 && l.band.t1 <= 1); });
});

test('평면 지도: 닫힌 가게뿐인 밤과 낮에는 따뜻한 빛을 칠하지 않는다', () => {
  const dark = fakeCanvas();
  C.draw(dark.ctx, list, VIEW, 3, [], NIGHT);
  assert.equal(dark.log.gradients, 0);
  assert.equal(dark.log.fills.filter(warm).length, 0);
  const day = fakeCanvas();
  C.draw(day.ctx, list, VIEW, 3, lamps, DAY);
  assert.equal(day.log.gradients, 0, '낮에는 문 연 가게도 웅덩이가 없다');
  assert.equal(day.log.fills.filter(warm).length, 0);
  assert.equal(day.log.lighter, 0);
});
