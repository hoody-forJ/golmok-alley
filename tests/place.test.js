// 고른 범위에서 나오는 가상 가게: 늘 같은지, 반경을 바꾸면 달라지는지, 처음 범위가 알려 온 이야기 그대로인지 본다
const test = require('node:test');
const assert = require('node:assert/strict');
for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley']) require('../js/' + f + '.js');
require('../data/map/seongsu.js');
const A = globalThis.Alley;
const P = A.place;
const L = A.alley;
const MAP = A.maps.seongsu;
const EDGE = P.bounds(MAP);
const night = (at, pledgeTo) => {
  const s = L.setRole(L.create(at), 'guest');
  return pledgeTo ? L.pledge(s, 'v1', pledgeTo) : s;
};
const at = (cx, cy, r) => P.make(cx, cy, r, EDGE);
const D = P.DEFAULT;
// 역, 연무장길, 뚝섬역 쪽, 동네의 북쪽과 남쪽, 공원(가까운 길로 옮겨진다)
const CENTRES = [[D.cx, D.cy], [10, 270], [120, 200], [-330, 80], [300, 200], [-700, -250], [200, 700], [-1600, 300]];
const RADII = [150, 200, 250, 300, 350];
const PLACES = CENTRES.flatMap(([x, y]) => RADII.map((r) => at(x, y, r)));

// 그 자리에서 지도 끝까지의 거리
const toEdge = (b, x, y) => Math.min(x - b.x0, b.x1 - x, y - b.y0, b.y1 - y);

test('처음 범위는 성수역에서 150m: 가게 8곳, 9/10, 예약 70 -> 71, 5곳, H는 이웃 한 곳, 6,954원과 -714원', () => {
  const s = night(null);
  const st = MAP.st.find((x) => x.n === '성수역');
  assert.deepEqual([D.cx, D.cy], [st.x, st.y], '지도 파일의 성수역 자리');
  assert.deepEqual(P.ORIGIN, { lat: MAP.lat, lon: MAP.lon, kx: MAP.kx, ky: MAP.ky }, '지도 파일의 원점');
  assert.deepEqual(at(D.cx, D.cy, 150), D, '역은 옮겨지지 않는다');
  assert.deepEqual(s.place, { cx: D.cx, cy: D.cy, r: 150 });
  // 여덟 곳이 모두 들어오는 가장 작은 50m 배수다
  assert.equal(P.shops(at(D.cx, D.cy, 150)).length, 8);
  assert.ok(P.shops(at(D.cx, D.cy, 100)).length < 8);
  assert.deepEqual(s.shops.map((x) => [x.id, x.x, x.k, x.m, x.crowd].join()),
    ['A,36,4,10,9', 'B,65,4,10,11', 'C,80,4,8,8', 'D,98,4,10,12', 'E,48,4,10,10', 'F,72,4,6,3', 'G,90,4,10,6', 'H,122,6,10,11']);
  const sum = (x) => Object.values(L.counts(x)).reduce((a, b) => a + b, 0);
  assert.equal(sum(s), 70);
  assert.equal(L.judge(s).lit, false);
  const t = L.setPhase(L.pledge(s, 'v1', 'A'), 'report');
  assert.equal(sum(t), 71);
  assert.deepEqual(t.result.open, ['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(t.result.off.H, { round: 2, reason: 'shops', have: 5, need: 6 });
  assert.equal(L.night(t).mine.profit, 6954);
  assert.equal(L.night(L.setPayments(t, 2)).mine.profit, -714);
});

test('반경이 커지면 가게가 하나씩 늘어 열두 곳까지, 앞의 가게는 그대로이고 결과도 달라진다', () => {
  assert.deepEqual(RADII.map((r) => P.shops(at(0, 0, r)).length), [8, 9, 10, 11, 12]);
  assert.equal(P.shops(at(0, 0, 500)).length, 12);
  assert.deepEqual(RADII.map((r) => L.judge(night(at(0, 0, r), 'A')).open.length), [5, 7, 7, 8, 8]);
  for (const r of RADII) assert.deepEqual(P.shops(at(0, 0, r)).slice(0, 8), P.shops(at(0, 0, 150)));
});

test('다섯 곳이 안 되는 좁은 범위: 있는 그대로 세고, 켜지지 않는다', () => {
  assert.deepEqual([10, 30, 50, 60, 100].map((r) => P.shops(at(0, 0, r)).length), [1, 1, 2, 2, 7]);
  for (const r of [10, 50, 60]) {
    const s = night(at(0, 0, r), 'A');
    assert.ok(s.shops.length < L.MIN_OPEN);
    assert.equal(L.judge(s).lit, false);
  }
});

test('어디에 서 있든 예약 하나로 골목이 켜지고, 없으면 켜지지 않고, 확인하는 순서는 상관없다', () => {
  for (const p of PLACES) {
    assert.ok(P.valid(p), JSON.stringify(p));
    assert.equal(L.judge(night(p)).lit, false, JSON.stringify(p));
    assert.deepEqual(L.closest(night(p)).adds, [{ id: 'A', n: 1 }]);
    const s = night(p, 'A');
    const want = L.judge(s).open.slice().sort();
    assert.ok(want.length >= 5);
    for (const shops of [s.shops.slice().reverse(), s.shops.slice(3).concat(s.shops.slice(0, 3))]) {
      assert.deepEqual(L.judge(Object.assign({}, s, { shops })).open.slice().sort(), want);
    }
  }
});

test('지도에 놓을 자리: 늘 같고, 걷는 거리 안이고, 겹치지 않고, 넓혀도 앞의 가게는 제자리다', () => {
  const seen = new Set();
  for (const p of PLACES) {
    const list = P.shops(p);
    const spots = P.put(list, p, MAP.roads);
    assert.deepEqual(P.put(list.slice().reverse(), p, MAP.roads), spots);
    const pts = list.map((s) => spots[s.id]);
    list.forEach((s) => assert.ok(Math.hypot(spots[s.id].x - p.cx, spots[s.id].y - p.cy) <= Math.max(s.x, P.OFF_ROAD) + 1, JSON.stringify(p) + s.id));
    pts.forEach((a, i) => pts.slice(0, i).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 12, JSON.stringify(p) + i)));
    const first = P.put(P.shops(at(p.cx, p.cy, 150)), p, MAP.roads);
    for (const id of Object.keys(first)) assert.deepEqual(spots[id], first[id]);
    seen.add(JSON.stringify(first));
  }
  assert.equal(seen.size, new Set(PLACES.map((p) => p.cx + ',' + p.cy)).size, '가운데가 다르면 자리도 다르다');
  // 길 자료가 없어도 자리는 있다
  assert.equal(Object.keys(P.put(P.shops(D), D, [])).length, 8);
});

test('반경 단위: 바꿔도 지금 반경은 그대로이고 다음에 누를 때 새 단위의 배수로 간다', () => {
  assert.equal(P.bigger(150, 50, EDGE), 200);
  assert.equal(P.smaller(150, 50), 100);
  assert.equal(P.bigger(150, 100, EDGE), 200);
  assert.equal(P.smaller(150, 100), 100);
  assert.equal(P.bigger(130, 50, EDGE), 150);
  assert.equal(P.smaller(130, 50), 100);
  assert.equal(P.smaller(130, 10), 120);
  // 한 단위보다 작아지지 않는다
  for (const n of [10, 50, 100]) { assert.equal(P.smaller(n, n), n); assert.equal(P.smaller(10, n), n); }
  // 가장자리를 끌면 단위에 맞는다
  assert.equal(P.snapRadius(173, 50, EDGE), 150);
  assert.equal(P.snapRadius(176, 50, EDGE), 200);
  assert.equal(P.snapRadius(3, 50, EDGE), 50);
  assert.equal(P.snapRadius(173, 10, EDGE), 170);
  assert.deepEqual([P.minutes(10), P.minutes(150), P.minutes(200), P.minutes(350)], [1, 2, 3, 5]);
});

test('지도의 끝: 원이 지도 밖으로 나가지 않고, 반경도 지도보다 커지지 않는다', () => {
  for (const b of [EDGE, { x0: -900, y0: -400, x1: 1200, y1: 800 }]) {
    const max = P.maxRadius(b);
    assert.equal(P.bigger(max, 50, b), max);
    assert.ok(P.snapRadius(99999, 100, b) <= max);
    for (const [x, y] of [[9999, 9999], [-9999, 40], [0, -9999], [33, 41]]) {
      for (const r of [10, 150, 400, 99999]) {
        const p = P.make(x, y, r, b);
        assert.ok(P.valid(p), JSON.stringify(p));
        assert.ok(toEdge(b, p.cx, p.cy) >= p.r - 10, JSON.stringify([x, y, p]));
        assert.deepEqual(P.make(p.cx, p.cy, p.r, b), p, '한 번 맞춘 자리는 다시 움직이지 않는다');
      }
    }
  }
  assert.ok(P.valid(P.make(NaN, undefined, 'x', EDGE)));
  for (const bad of [null, {}, { cx: 1, cy: 0, r: 150 }, { cx: 0, cy: 0, r: 0 }, { cx: 0, cy: 0, r: 155 }, { cx: 0, cy: 0, r: 99990 }, { cx: 99990, cy: 0, r: 150 }]) assert.equal(P.valid(bad), false);
});

test('내 위치: 100m 칸으로만 돌려주고, 지도 밖이거나 값이 없으면 null', () => {
  // 성수역에서 조금 떨어진 자리. 같은 칸의 두 위치는 구별되지 않는다
  const a = P.locate(37.5441, 127.0561, EDGE);
  assert.deepEqual(a, P.locate(37.54395, 127.05637, EDGE));
  assert.ok(a.x % 100 === 0 && a.y % 100 === 0);
  assert.deepEqual(Object.keys(a), ['x', 'y']);
  // 지도 안이라도 성수동 밖이면 성수가 아니다 (건대입구역, 강 건너)
  for (const [lat, lon] of [[35.1, 129], [37.5404, 127.0702], [37.5285, 127.0325]]) assert.equal(P.locate(lat, lon, EDGE), null);
  assert.equal(P.locate(NaN, 127, EDGE), null);
  assert.equal(P.locate(37.5441, 127.0561, null), null);
});

test('범위는 예약 단계까지만 바꾸고, 바꾸면 그 범위의 가게로 새로 시작한다', () => {
  const p = at(100, 50, 250);
  const s = L.setPlace(L.create(), p);
  assert.deepEqual(s.place, p);
  assert.equal(s.shops.length, 10);
  assert.equal(L.setPlace(L.setPhase(L.create(), 'condition'), p).place.r, 150);
  const moved = L.setPlace(night(null, 'A'), p);
  assert.deepEqual([moved.phase, moved.role, moved.place, moved.pledges], ['pledge', 'guest', p, {}]);
  const judged = L.setPhase(night(null, 'A'), 'result');
  assert.equal(L.setPlace(judged, p), judged);
  assert.deepEqual(L.setPhase(L.setPhase(s, 'condition'), 'intro').place, p);
});

test('방의 상태와 저장한 상태: 범위가 함께 가고, 범위가 없는 옛 상태는 처음 범위다', () => {
  for (const p of [D, at(100, 50, 250), at(0, 0, 350), at(0, 0, 50)]) {
    const s = L.setPhase(night(p, 'A'), 'result');
    const packed = JSON.parse(JSON.stringify(L.pack(s, 3)));
    assert.deepEqual(Object.keys(packed.place), ['cx', 'cy', 'r']);
    const got = L.unpack(packed);
    assert.deepEqual(got.place, Object.assign({}, p));
    assert.deepEqual(got.shops, s.shops);
    assert.deepEqual(got.result, s.result);
    assert.deepEqual(L.restore(JSON.parse(JSON.stringify(s))), s);
  }
  const old = L.pack(night(null, 'A'), 3);
  delete old.place;
  assert.deepEqual(L.unpack(old).place, Object.assign({}, D));
  // 범위와 가게 목록이 맞지 않으면 받지 않는다
  assert.equal(L.unpack(Object.assign({}, old, { place: at(0, 0, 250) })), null);
  assert.equal(L.unpack(Object.assign({}, old, { place: { r: 150 } })), null);
});

test('성수동 어디를 눌러도: 원이 지도 안에 있고, 가게 여덟 곳이 길 위에 서고, 서로 겹치지 않는다', () => {
  const list = P.shops(D);
  const onRoad = (q) => MAP.roads.some((r) => {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const [x, y, u, v] = r.p.slice(i, i + 4);
      const len = (u - x) ** 2 + (v - y) ** 2 || 1;
      const t = Math.min(1, Math.max(0, ((q.x - x) * (u - x) + (q.y - y) * (v - y)) / len));
      if (Math.hypot(x + t * (u - x) - q.x, y + t * (v - y) - q.y) < 1.5) return true;
    }
    return false;
  });
  let n = 0;
  for (let x = MAP.w; x <= MAP.e; x += 310) for (let y = MAP.n; y <= MAP.s; y += 270) {
    const p = at(x, y, 150);
    assert.ok(toEdge(EDGE, p.cx, p.cy) >= 500, JSON.stringify(p));
    const spots = Object.values(P.put(list, p, MAP.roads));
    spots.forEach((s) => assert.ok(onRoad(s) && Math.hypot(s.x - p.cx, s.y - p.cy) <= p.r, JSON.stringify([p, s])));
    spots.forEach((a, i) => spots.slice(0, i).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 12, JSON.stringify([p, a, b]))));
    n += 1;
  }
  assert.ok(n > 150);
});

test('역 세 곳: 지도 파일의 자리 그대로이고, 어느 역에서 시작해도 가게 8곳과 예약 한 건으로 5곳이 열린다', () => {
  const st = P.stations(MAP);
  assert.deepEqual(st.map((s) => s.name), ['성수역', '뚝섬역', '서울숲역']);
  assert.deepEqual([st[0].x, st[0].y], [D.cx, D.cy]);
  st.forEach((s) => {
    const p = at(s.x, s.y, D.r);
    assert.ok(Math.hypot(p.cx - s.x, p.cy - s.y) < D.r, s.name + ': 역이 처음 범위 안에 있다');
    assert.equal(P.shops(p).length, 8, s.name);
    assert.equal(L.judge(night(p, null)).open.length, 0, s.name);
    assert.equal(L.judge(night(p, "A")).open.length, 5, s.name);
  });
  assert.deepEqual(P.stations(null), []);
});
