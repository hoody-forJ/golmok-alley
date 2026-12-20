// 접힌 땅 점이 거짓말하지 않는지, 지도 위의 작은 것들이 44px 누르는 자리를 갖는지, 초점 고리가 다른 단추와 같은지 본다.
// 브라우저 없이 css/map.css의 규칙을 직접 맞춰 본다(이 파일에 필요한 만큼만 아는 작은 선택자 맞추개)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const M = require('../js/map.js');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = read('css/map.css');

// 규칙: { sel, decl } (@media 안의 규칙도 함께. 이 시험이 보는 배경색은 @media에서 바뀌지 않는다)
const rules = [];
CSS.replace(/([^{}]+)\{([^{}]*)\}/g, (_, sel, decl) => { sel.split(',').forEach((s) => rules.push({ sel: s.trim(), decl, at: rules.length })); return ''; });

// 단순 선택자 하나를 { cls, attr, not, bad }로
function compound(s) {
  const out = { cls: [], attr: {}, not: [], bad: false };
  let rest = s.replace(/:not\(\.([\w-]+)\)/g, (_, c) => { out.not.push(c); return ''; })
    .replace(/\[([\w-]+)="([^"]*)"\]/g, (_, k, v) => { out.attr[k] = v; return ''; })
    .replace(/\.([\w-]+)/g, (_, c) => { out.cls.push(c); return ''; });
  if (rest.trim()) out.bad = true;   // :focus-visible, ::before, 태그 이름 등: 이 시험의 대상이 아니다
  return out;
}
const fits = (c, node) => c.cls.every((k) => node.cls.indexOf(k) >= 0) && c.not.every((k) => node.cls.indexOf(k) < 0) && Object.keys(c.attr).every((k) => node.attr[k] === c.attr[k]);
const weight = (c) => c.cls.length + c.not.length + Object.keys(c.attr).length;

// 땅 점(.pin-foot)의 배경색: 단계와 가게의 상태로 정해진다
function footColour(phase, states, dot) {
  const app = { cls: ['app'], attr: { 'data-phase': phase } };
  const pins = { cls: ['map-pins'], attr: {} };
  const shop = { cls: ['pin', 'pin-shop'].concat(states.map((s) => 'is-' + s), dot ? ['is-dot'] : []), attr: {} };
  const foot = { cls: ['pin-foot'], attr: {} };
  let best = null;
  rules.forEach((r) => {
    const m = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/.exec(r.decl);
    if (!m) return;
    const parts = r.sel.split(/\s+/).map(compound);
    if (parts.some((p) => p.bad)) return;
    const last = parts[parts.length - 1];
    if (!fits(last, foot) || last.cls.indexOf('pin-foot') < 0) return;
    const up = parts.slice(0, -1);
    if (!up.every((p) => [app, pins, shop].some((n) => fits(p, n)))) return;
    const w = parts.reduce((a, p) => a + weight(p), 0);
    if (!best || w > best.w || (w === best.w && r.at > best.at)) best = { w, at: r.at, v: m[1].trim() };
  });
  return best ? best.v : '(none)';
}

const PHASES = ['intro', 'condition', 'pledge', 'result', 'report'];
const STATES = ['full', 'open', 'out', 'mine', 'own', 'pin', 'key', 'on', 'dim', 'match'];
function* subsets() {
  // 실제로 함께 오는 것만: open과 out은 함께 오지 않는다
  for (let mask = 0; mask < 1 << STATES.length; mask += 1) {
    const s = STATES.filter((_, i) => mask & (1 << i));
    if (s.indexOf('open') >= 0 && s.indexOf('out') >= 0) continue;
    if (s.indexOf('dim') >= 0 && s.indexOf('match') >= 0) continue;
    yield s;
  }
}

test('접힌 땅 점: 모든 단계에서 펼친 이름표 밑의 땅 점과 같은 색이다', () => {
  let n = 0;
  PHASES.forEach((phase) => {
    for (const s of subsets()) {
      assert.equal(footColour(phase, s, true), footColour(phase, s, false), phase + ' [' + s.join(' ') + ']: 접힌 점과 이름표 밑의 점의 색이 다르다');
      n += 1;
    }
  });
  assert.ok(n > 1000);
});

test('접힌 땅 점: 불빛 색은 20시 30분에 여는 가게에만 있다', () => {
  // 다른 가게에 예약해서 아무도 열지 않은 밤: 예약이 다 모였어도 열지 않는 가게의 점은 밤의 흰색
  assert.equal(footColour('result', ['full', 'out'], true), 'var(--on-night)');
  assert.equal(footColour('result', ['full', 'out', 'key'], true), 'var(--on-night)');
  assert.equal(footColour('result', ['full'], true), 'var(--on-night)', '확인 장면에서 아직 정해지지 않은 가게');
  assert.equal(footColour('result', ['full', 'open'], true), 'var(--lamp)');
  assert.equal(footColour('result', ['open', 'mine'], true), 'var(--lamp)');
  // 17시: 다 모인 가게라도 점은 먹색(다 모였다는 것은 판과 핀의 색이 말한다)
  assert.equal(footColour('pledge', ['full', 'pin'], true), 'var(--ink)');
  assert.equal(footColour('pledge', ['full'], true), 'var(--ink)');
  assert.equal(footColour('condition', [], true), 'var(--ink)');
  // 다음 날: 이름표 밑의 점처럼 먹색
  assert.equal(footColour('report', ['full', 'open'], true), 'var(--ink)');
  PHASES.forEach((phase) => {
    for (const s of subsets()) {
      const lamp = footColour(phase, s, true) === 'var(--lamp)';
      assert.equal(lamp, phase === 'result' && s.indexOf('open') >= 0, phase + ' [' + s.join(' ') + ']');
    }
  });
});

test('누르는 자리: 점과 핀은 44px을 갖고, 이웃과 겹치는 자리는 가운데에서 나뉜다', () => {
  assert.equal(M.TAP, 44);
  // 홀로 있으면 44x44
  const one = M.touchAreas([{ x: 100, y: 100 }], 44)[0];
  assert.deepEqual([one.x1 - one.x0, one.y1 - one.y0], [44, 44]);
  // 정해진 씨앗의 난수로 몰려 있는 점들
  let seed = 11;
  const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let n = 0; n < 200; n += 1) {
    const cs = Array.from({ length: 2 + Math.floor(r() * 12) }, () => ({ x: Math.round(r() * 200), y: Math.round(r() * 200) }));
    const a = M.touchAreas(cs, 44);
    a.forEach((p, i) => {
      // 자기 가운데를 품고, 44px보다 크지 않다
      assert.ok(p.x0 <= cs[i].x && cs[i].x <= p.x1 && p.y0 <= cs[i].y && cs[i].y <= p.y1, '가운데가 자리 밖');
      assert.ok(p.x1 - p.x0 <= 44 && p.y1 - p.y0 <= 44);
      // 22px 안에 이웃이 없는 쪽으로는 다 갖는다
      const near = cs.some((c, j) => j !== i && Math.abs(c.x - cs[i].x) < 44 && Math.abs(c.y - cs[i].y) < 44);
      if (!near) assert.deepEqual([p.x1 - p.x0, p.y1 - p.y0], [44, 44]);
      a.forEach((q, j) => {
        if (j <= i) return;
        const over = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 0 && Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) > 0;
        assert.ok(!over, '두 누르는 자리가 겹친다');
      });
    });
  }
});

test('누르는 자리: 지도 단추와 점은 css에서 44px(--tap), 누를 수 없는 이름표는 손가락을 받지 않는다', () => {
  const tokens = read('css/tokens.css');
  assert.match(tokens, /--tap:\s*44px/);
  assert.match(CSS, /\.map-btn \{[^}]*width: 40px; height: 40px/);
  assert.match(CSS, /\.map-tools \.map-btn::before \{[^}]*inset: calc\(\(40px - var\(--tap\)\) \/ 2 - 1px\)/);
  assert.match(CSS, /\.map-pins \.pin-shop\.is-dot \{[^}]*width: var\(--tap\); height: var\(--tap\)/);
  assert.match(CSS, /\.map-pins \.pin-shop\.is-dot::before \{[^}]*var\(--hit-t, 0\)[^}]*pointer-events: auto/);
  assert.match(CSS, /\.map-pins \.pin-shop\[role="img"\], \.map-pins \.pin-shop\[role="img"\]::before \{ pointer-events: none; \}/);
  // 같은 규칙이 js/map.js에서 자리를 준다
  const js = read('js/map.js');
  assert.match(js, /setProperty\('--hit-' \+ k/);
});

test('초점 고리: 지도 위의 이름표, 점, 지도 단추가 다른 모든 단추와 같은 고리를 쓴다', () => {
  const app = read('css/app.css');
  const ring = /:focus-visible \{ outline: 2px solid var\(--text\); outline-offset: 2px; \}/;
  assert.match(app, ring, 'css/app.css의 고리');
  assert.match(CSS, /\.map-pins \.pin-shop:focus-visible \{ outline: 2px solid var\(--text\); outline-offset: 2px; \}/);
  assert.match(CSS, /\.map-pins \.pin-shop\.is-dot:focus-visible \.pin-foot \{ outline: 2px solid var\(--text\); outline-offset: 2px; \}/);
  assert.match(CSS, /\.map-tools \.map-btn:focus-visible \{ outline: 2px solid var\(--text\); outline-offset: 2px; \}/);
  // 다른 모양의 고리(그림자로 그린 고리, 늘 먹색인 고리)는 남지 않는다
  assert.doesNotMatch(CSS, /focus-visible[^{]*\{[^}]*box-shadow: 0 0 0/);
  // 늘 먹색인 고리는 지도 위에서 var(--text)의 고리로 덮인다(규칙이 뒤에 있고 더 구체적이다)
  assert.ok(CSS.indexOf('.map-tools .map-btn:focus-visible') > CSS.indexOf('.map-btn:focus-visible { outline: 2px solid var(--ink)'));
  assert.ok(CSS.indexOf('.map-tools .map-btn::before') > CSS.indexOf('.map-btn::before { content'));
});
