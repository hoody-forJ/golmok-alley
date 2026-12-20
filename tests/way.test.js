// 가게까지 가는 길 (FACTS_ADD A19): 방향, 여덟 방향의 말, 5m 단위의 곧은 거리, 걷는 시간, 가게마다의 정보
const test = require('node:test');
const assert = require('node:assert/strict');
for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'way']) require('../js/' + f + '.js');
require('../data/map/seongsu.js');
const A = globalThis.Alley;
const W = A.way;
const L = A.alley;
const o = { x: 0, y: 0 };

test('방향: 북쪽 0도, 시계 방향 (y는 남쪽이 +)', () => {
  assert.equal(W.bearing(o, { x: 0, y: -100 }), 0);
  assert.equal(W.bearing(o, { x: 100, y: 0 }), 90);
  assert.equal(W.bearing(o, { x: 0, y: 100 }), 180);
  assert.equal(W.bearing(o, { x: -100, y: 0 }), 270);
  assert.equal(W.bearing(o, { x: 100, y: -100 }), 45);
  assert.equal(W.bearing(o, { x: -1, y: -1000 }), 0);
});

test('여덟 방향의 말', () => {
  const want = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
  want.forEach((w, i) => assert.equal(W.word(i * 45), w));
  assert.equal(W.word(22), '북');
  assert.equal(W.word(23), '북동');
  assert.equal(W.word(338), '북');
  assert.equal(W.word(-45), '북서');
});

test('거리는 5m 단위, 적어도 5m. 걷는 시간은 1분에 67m, 적어도 1분', () => {
  assert.equal(W.metres(o, { x: 0, y: 0 }), 5);
  assert.equal(W.metres(o, { x: 3, y: 4 }), 5);
  assert.equal(W.metres(o, { x: 0, y: 118 }), 120);
  assert.equal(W.metres(o, { x: 0, y: 122 }), 120);
  assert.equal(W.minutes(5), 1);
  assert.equal(W.minutes(120), 2);
  assert.equal(W.minutes(200), 3);
});

test('가게마다: 성수역에서 시작하면 from은 start, 곧은 거리이고 핀과 같은 자리', () => {
  const st = L.setRole(L.create(), 'guest');
  const spots = A.place.put(A.place.shops(st.place), st.place, A.maps.seongsu.roads);
  st.shops.forEach((s) => {
    const i = W.infoFor(st, s.id);
    assert.ok(i, s.id);
    assert.equal(i.from, 'start');
    assert.equal(i.name, '성수역');
    assert.equal(i.kind, 'straight');
    assert.equal(i.metres % 5, 0);
    assert.ok(i.metres >= 5 && i.metres < 400, s.id + ' ' + i.metres);
    assert.equal(i.minutes, Math.max(1, Math.round(i.metres / 67)));
    assert.ok(['북', '북동', '동', '남동', '남', '남서', '서', '북서'].includes(i.word));
    assert.deepEqual([i.x1, i.y1], [spots[s.id].x, spots[s.id].y]);
  });
  assert.equal(W.fromText(W.startOf(st)), '성수역에서');
});

test('내 위치를 받은 자리에서 시작하면 from은 me, 다른 곳으로 옮기면 다시 start', () => {
  const at = A.place.make(300, 200, 150, A.place.bounds(A.maps.seongsu));
  const st = L.setRole(L.create(at), 'guest');
  W.me({ x: 300, y: 200 });
  assert.equal(W.infoFor(st, 'A').from, 'me');
  assert.equal(W.fromText(W.startOf(st)), '내 위치에서');
  W.me(null);
  assert.equal(W.infoFor(st, 'A').from, 'start');
  assert.equal(W.fromText(W.startOf(st)), '고른 자리에서');
});

test('보이는 말은 js/copy.js의 way 묶음에 있다. 곧은 거리는 직선이라고 쓴다', () => {
  const c = A.copy.way;
  assert.equal(c.dir('북동') + ' ' + c.metres(120) + ' · ' + c.walk(2), '북동쪽 120m · 걸어서 약 2분');
  assert.equal(c.straight(120), '직선 120m');
  assert.equal(c.street(180), '길 따라 180m');
  assert.equal(c.lead('성수역에서'), '성수역에서 잰 직선 거리예요.');
});

test('지도의 선: 밝은 지도에서는 먹색, 밤의 지도(20시 30분 결과)에서는 밤 위의 밝은 글자색', () => {
  const seen = [];
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : () => {}),
    set: (t, k, v) => { if (k === 'strokeStyle') seen.push(v); t[k] = v; return true; }
  });
  ctx.measureText = () => ({ width: 40 });
  const toPx = (x, y) => [x, y];
  const r = { x0: 0, y0: 0, x1: 200, y1: 0, label: '직선 30m', kind: 'straight' };
  W.paint(ctx, toPx, 1, r, false);
  assert.equal(seen[0].toUpperCase(), '#1D1D1F');
  seen.length = 0;
  W.paint(ctx, toPx, 1, r, true);
  assert.equal(seen[0].toUpperCase(), '#F3F2EE');
});

test('가게 카드의 거리 글은 직선이라고 말한다 (A19)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'js', 'way.js'), 'utf8');
  const card = src.slice(src.indexOf('function cardLine'), src.indexOf('// ---------- 나침반'));
  assert.match(card, /C\(\)\.straight\(i\.metres\)/);
});
