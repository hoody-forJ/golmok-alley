// 성수동 실제 도로 기반 도보 길안내(js/nav.js), 야간 점등 코스, 도보 시뮬레이터, 첫 방문 튜토리얼(js/tour.js) 검증
const test = require('node:test');
const assert = require('node:assert/strict');

for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'city', 'nav', 'way', 'tour']) {
  require('../js/' + f + '.js');
}
require('../data/map/seongsu.js');

const A = globalThis.Alley;
const N = A.nav;
const W = A.way;
const L = A.alley;
const T = A.tour;

test('성수동 OSM 도로 그래프: 교차점과 연결이 정상 구축된다', () => {
  const g = N.getGraph(A.maps.seongsu);
  assert.ok(g, '그래프 생성');
  assert.ok(g.nodes.length > 3000, '노드 수 ' + g.nodes.length);
  assert.ok(g.edgeList.length > 4000, '간선 수 ' + g.edgeList.length);
});

test('성수역에서 8개 기본 가게 모두 실제 도로 경로(street)와 턴바이턴 안내를 만든다', () => {
  const st = L.setRole(L.create(), 'guest');
  st.shops.forEach((s) => {
    const info = W.infoFor(st, s.id);
    assert.ok(info, s.id);
    assert.equal(info.kind, 'street', s.id + '은 실제 도로 경로여야 한다');
    assert.ok(info.points.length >= 2, s.id + ' 경로 좌표');
    assert.ok(info.steps.length >= 2, s.id + ' 턴바이턴 단계');
    assert.equal(info.steps[0].kind, 'start');
    assert.equal(info.steps[info.steps.length - 1].kind, 'arrive');
    assert.equal(info.metres % 5, 0);
    assert.ok(info.metres >= 5 && info.metres < 1200, s.id + ' 거리 ' + info.metres);
    assert.equal(info.minutes, Math.max(1, Math.round(info.metres / 67)));
  });
});

test('회전 방향 판정: 북쪽 진행 기준 동쪽은 우회전, 서쪽은 좌회전', () => {
  assert.equal(N.classifyTurn(0, -10, 10, 0), 'right');
  assert.equal(N.classifyTurn(0, -10, -10, 0), 'left');
  assert.equal(N.classifyTurn(0, -10, 0, -10), 'straight');
  assert.equal(N.classifyTurn(10, 0, 0, 10), 'right');
  assert.equal(N.classifyTurn(10, 0, 0, -10), 'left');
});

test('20시 30분 점등 코스: 열린 5개 가게를 내 예약 가게부터 최적 도보 순서로 잇는다', () => {
  let st = L.setRole(L.create(), 'guest');
  st = L.pledge(st, 'v1', 'A');
  const j = L.judge(st);
  assert.equal(j.lit, true);
  assert.equal(j.open.length, 5);
  const spots = W.spotsOf(st);
  const openShops = j.open.map((id) => {
    const s = L.shopOf(st, id);
    const sp = spots[id];
    return { id, label: L.label(s), trade: s.trade, x: sp.pinX ?? sp.x, y: sp.pinY ?? sp.y };
  });
  const course = N.planCourse({ x: st.place.cx, y: st.place.cy, name: '성수역' }, openShops, {
    mapData: A.maps.seongsu,
    firstId: 'A'
  });
  assert.ok(course);
  assert.equal(course.stops.length, 5);
  assert.equal(course.stops[0].id, 'A');
  assert.equal(course.stops[0].order, 1);
  assert.equal(course.stops[4].order, 5);
  assert.ok(course.points.length >= 10);
  assert.ok(course.totalMetres > 100);
  assert.equal(course.totalMinutes, Math.max(1, Math.round(course.totalMetres / 67)));
});

test('도보 시뮬레이터: 경로를 따라 전진하고 남은 거리·진행률·도착 상태를 갱신한다', () => {
  const route = {
    points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }],
    metres: 200,
    minutes: 3,
    steps: [
      { kind: 'start', text: '성수역 출발', distAt: 0 },
      { kind: 'straight', text: '아차산로 따라 100m 이동', distAt: 0 },
      { kind: 'right', text: '연무장길 방면 우회전 후 100m', distAt: 100 },
      { kind: 'arrive', text: '카페 A 도착', distAt: 200 }
    ]
  };
  let lastSnap = null;
  const w = N.createWalker(route, { onUpdate: (s) => { lastSnap = s; } });
  const s0 = w.snapshot();
  assert.equal(s0.progress, 0);
  assert.equal(s0.remainingMetres, 200);
  assert.equal(s0.arrived, false);

  const s1 = w.advanceBy(100);
  assert.ok(Math.abs(s1.x - 100) < 0.1 && Math.abs(s1.y) < 0.1);
  assert.equal(s1.remainingMetres, 100);
  assert.equal(s1.stepIndex, 2);
  assert.ok(lastSnap);

  const s2 = w.advanceBy(120);
  assert.equal(s2.arrived, true);
  assert.equal(s2.remainingMetres, 0);
  assert.equal(s2.progress, 1);
  assert.equal(s2.stepIndex, 3);
  w.destroy();
});

test('첫 방문 튜토리얼: 4단계 안내가 있고 발표·QR 방 모드에서는 자동 표시하지 않는다', () => {
  assert.equal(T.STEPS.length, 4);
  T.STEPS.forEach((s) => {
    assert.ok(s.title.length > 5);
    assert.ok(s.body.length > 10);
    assert.ok(Array.isArray(s.tips) && s.tips.length >= 2);
  });
  assert.equal(T.maybeAutoOpen({ present: true, guestRoom: false }), false);
  assert.equal(T.maybeAutoOpen({ present: false, guestRoom: true }), false);
});
