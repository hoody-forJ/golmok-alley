// 성수 실제 지도 모드(data/map/seongsu-pois.js, js/real-mode.js) 검증
const test = require('node:test');
const assert = require('node:assert/strict');

for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'city', 'nav', 'way', 'real-mode']) {
  require('../js/' + f + '.js');
}
require('../data/map/seongsu.js');
require('../data/map/seongsu-pois.js');

const A = globalThis.Alley;
const R = A.realMode;

test('성수 실제 매장 데이터: 500곳 이상의 유효한 OSM POI가 들어 있다', () => {
  const pois = R.allPois();
  assert.ok(pois.length >= 500, '실제 매장 수 ' + pois.length);
  assert.match(A.pois.seongsu.credit, /OpenStreetMap/);
  const cats = new Set(pois.map((p) => p.c));
  for (const c of ['cafe', 'dessert', 'food', 'bar', 'goods']) assert.ok(cats.has(c), c + ' 업종 포함');
  pois.forEach((p) => {
    assert.ok(p.id && p.n && Number.isFinite(p.x) && Number.isFinite(p.y));
  });
});

test('필터링: 반경, 업종, 로컬 매장만(프랜차이즈 제외), 전체 검색, 밤 희망만', () => {
  const pois = R.allPois();
  const nearAll = R.filterPois(pois, { cx: 0, cy: 0, radius: 300, category: 'all', localOnly: false });
  const nearLocal = R.filterPois(pois, { cx: 0, cy: 0, radius: 300, category: 'all', localOnly: true });
  assert.ok(nearAll.length > nearLocal.length, '프랜차이즈 제외 시 체인이 걸러진다');
  assert.ok(nearLocal.every((x) => !x.poi.ch));

  const cafes = R.filterPois(pois, { cx: 0, cy: 0, radius: 500, category: 'cafe', localOnly: true });
  assert.ok(cafes.length >= 5, '성수역 반경 500m 로컬 카페 수 ' + cafes.length);
  assert.ok(cafes.every((x) => x.poi.c === 'cafe'));

  // 검색은 반경 밖의 성수 전체 매장도 찾는다
  const onion = R.filterPois(pois, { cx: 0, cy: 0, radius: 150, query: '어니언', localOnly: true });
  assert.ok(onion.some((x) => x.poi.n.includes('어니언')), '카페 어니언 검색');

  // 밤 희망 필터
  const pickId = nearLocal[0].poi.id;
  const wished = R.filterPois(pois, { cx: 0, cy: 0, radius: 300, wishOnly: true, wishes: new Set([pickId]) });
  assert.equal(wished.length, 1);
  assert.equal(wished[0].poi.id, pickId);
});

test('성수역·뚝섬역·서울숲역에서 저녁→카페→바 자동 코스를 실제 도로 경로로 생성한다', () => {
  const pois = R.allPois();
  for (const st of R.STATIONS) {
    const plan = R.autoRecommendCourse(pois, st, 350, { localOnly: true });
    assert.ok(plan, st.name + ' 코스 생성');
    assert.ok(plan.stops.length >= 2 && plan.stops.length <= 3, st.name + ' 정거장 수');
    assert.ok(plan.points.length >= 4, st.name + ' 도로 경로 좌표');
    assert.ok(plan.totalMetres >= 30 && plan.totalMinutes >= 1);
  }
});

test('외부 지도 링크: 네이버지도와 카카오맵 검색 URL을 생성한다', () => {
  const u = R.externalUrls({ n: '카페 어니언' });
  assert.match(u.naver, /^https:\/\/map\.naver\.com\/p\/search\//);
  assert.match(u.kakao, /^https:\/\/map\.kakao\.com\/\?q=/);
  assert.ok(decodeURIComponent(u.naver).includes('성수 카페 어니언'));
});
