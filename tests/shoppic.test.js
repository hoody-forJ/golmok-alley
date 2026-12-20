// 가게 그림에는 가게 id가 함께 간다(가게마다 제 그림), 식당 F의 찾는 말은 그림과 맞는다(숯불구이)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('icon은 가게 id를 A.fx.picture에 넘긴다', () => {
  globalThis.Alley = globalThis.Alley || {};
  const A = globalThis.Alley;
  const seen = [];
  const saved = A.fx;
  A.fx = { KINDS: ['food', 'cafe', 'dessert', 'goods'], picture: (k, s, id) => { seen.push([k, s, id]); return { k, s, id }; } };
  try {
    const body = src('js/ui.js').match(/function icon\(kind, id\) \{\n[^\n]*\n([^\n]*)\n/);
    assert.ok(body, 'icon(kind, id)');
    const icon = new Function('A', 'return function (kind, id) {' + body[1] + '\nreturn null; };')(A);
    icon('food', 'F');
    icon('cafe');
    assert.deepEqual(seen, [['food', 'off', 'F'], ['cafe', 'off', undefined]]);
  } finally { A.fx = saved; }
});

test('목록의 줄과 지도의 핀은 가게 id를 넘긴다', () => {
  assert.match(src('js/guest.js'), /icon\(d\.trade, d\.id\)/);
  const mv = src('js/mapview.js');
  assert.equal((mv.match(/A\.dom\.icon\(shop\.trade, shop\.id\)/g) || []).length, 2);
  assert.doesNotMatch(mv, /A\.dom\.icon\(shop\.trade\)/);
});

test('식당 F의 찾는 말: 식사, 숯불구이, 고기', () => {
  globalThis.Alley = globalThis.Alley || {};
  const P = require('../js/place.js');
  const f = (P.reviews || globalThis.Alley.place.reviews)('F');
  assert.deepEqual([...f.words], ['식사', '숯불구이', '고기']);
  assert.deepEqual([...f.tags], ['조용한대화', '술없이2차']);
});

test('역의 노선 배지: 2호선 두 역은 초록 2, 서울숲역은 수인분당선 노랑에 숫자 없음', () => {
  const M = require('../js/map.js');
  assert.deepEqual({ ...M.lineOf('성수역') }, { colour: '#00A84D', mark: '2' });
  assert.deepEqual({ ...M.lineOf('뚝섬역') }, { colour: '#00A84D', mark: '2' });
  assert.deepEqual({ ...M.lineOf('서울숲역') }, { colour: '#F5A200', mark: '' });
  assert.equal(M.lineOf('없는역'), null);
});

test('핀이 처음 나타나는 움직임: 40ms 간격, 하나는 400ms 아래, 움직임을 줄이면 멈춘다', () => {
  const V = require('../js/mapview.js');
  assert.equal(V.RISE.step, 40);
  assert.ok(V.RISE.ms < 400);
  const css = src('css/map.css');
  assert.match(css, /pin-rise 320ms[^;]*calc\(var\(--rise, 0\) \* 40ms\)/);
  assert.match(css, /@keyframes pin-rise \{ from \{ opacity: 0; translate: 0 6px; \}/);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.pin, \.pin \* \{ animation: none !important; transition: none !important; \}/);
  assert.match(reduced, /\.pin-shop:active \{ scale: none !important; \}/);
});

test('예시 광고의 가게는 지도에서도 같은 칩 글(js/copy.js)을 쓰고, 배지만 1.2배', () => {
  assert.match(src('js/mapview.js'), /h\('span', 'pin-ad', T\(\)\.ad\.chip\)/);
  assert.match(src('css/ad.css'), /\.app\[data-phase="pledge"\] \.pin-shop\.is-ad \.pin-glyph \{ transform: scale\(1\.2\); \}/);
});
