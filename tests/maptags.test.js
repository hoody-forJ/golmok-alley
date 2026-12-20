// 지도의 이름표, 찾기와의 약속, 시작과 평면 지도로 물러서기를 브라우저 없이 본다.
// 이름표: 판끼리 겹치지 않고, 지도 밖이나 아래 판에 잘리지 않고, 자리가 없으면 땅 점으로 접힌다.
// 휴대폰 보고서의 낮은 띠 지도에는 빈 흰 판이 남지 않는다. 3D가 없거나 그림판을 잃으면 평면 지도가 남는다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const M = require('../js/map.js');
const V = require('../js/mapview.js');

const ENV = { W: 390, H: 420, bottom: 420, blocks: [], post: { short: 12, tall: 40 }, tail: 14, foot: 3 };
const hit = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0;
// 정해진 씨앗의 난수(시험이 늘 같게)
function rand(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function check(items, env, got) {
  const plates = items.filter((it) => got.get(it.id) && !got.get(it.id).dot);
  const bottom = env.bottom === undefined ? env.H : env.bottom;
  plates.forEach((it) => {
    const r = got.get(it.id);
    assert.ok(r.box.x0 >= 0 && r.box.y0 >= 0 && r.box.x1 <= env.W && r.box.y1 <= bottom, it.id + ' 판이 지도 밖이나 아래 판에 걸린다');
    (env.blocks || []).filter((b) => !b.soft).forEach((b) => assert.ok(!hit(r.box, b), it.id + ' 판이 지도 단추나 알약을 덮는다'));
    plates.forEach((o) => {
      if (o === it) return;
      const q = got.get(o.id);
      assert.ok(!hit(r.box, q.box), it.id + '와 ' + o.id + '의 판이 겹친다');
      assert.ok(!hit(r.box, q.stem), it.id + '의 판이 ' + o.id + '의 기둥을 덮는다');
    });
  });
  return plates.length;
}

test('이름표: 가게가 몰려 있어도 판끼리 겹치지 않고, 지도 밖이나 아래 판에 잘리지 않는다', () => {
  const r = rand(7);
  for (let n = 0; n < 300; n += 1) {
    const W = 300 + Math.round(r() * 1300);
    const H = 160 + Math.round(r() * 700);
    const env = Object.assign({}, ENV, { W, H, bottom: H - Math.round(r() * H * 0.5), blocks: [{ x0: 12, y0: 12, x1: 12 + W * 0.6, y1: 44 }, { x0: W - 56, y0: H * 0.6, x1: W - 12, y1: H * 0.6 + 40 }] });
    const count = 2 + Math.floor(r() * 14);
    const cx = W * (0.2 + r() * 0.6);
    const cy = H * (0.2 + r() * 0.6);
    const spread = 20 + r() * 300;
    const items = Array.from({ length: count }, (_, i) => ({ id: 'S' + i, x: cx + (r() - 0.5) * spread, y: cy + (r() - 0.5) * spread, w: r() < 0.2 ? 24 : 90 + Math.round(r() * 80), h: r() < 0.2 ? 24 : 28, rank: i, must: i < 3 }));
    check(items, env, M.layout(items, env));
  }
});

test('이름표: 자리가 넉넉하면 모두 판을 지키고, 자리가 없으면 땅 점으로 접힌다', () => {
  const far = [{ id: 'A', x: 80, y: 120, w: 110, h: 28, rank: 0 }, { id: 'B', x: 300, y: 300, w: 110, h: 28, rank: 1 }];
  const got = M.layout(far, ENV);
  assert.equal(check(far, ENV, got), 2);
  // 같은 자리에 둘: 먼저 보일 것이 판을, 다른 것은 땅 점을
  const same = [{ id: 'A', x: 200, y: 200, w: 110, h: 28, rank: 1 }, { id: 'B', x: 202, y: 201, w: 110, h: 28, rank: 0 }];
  const two = M.layout(same, ENV);
  assert.equal(two.get('B').dot, undefined);
  assert.equal(two.get('A').dot, true);
  // 위쪽 끝에 붙은 가게는 판을 세울 자리가 없다(잘리지 않게 점으로)
  const top = [{ id: 'T', x: 200, y: 20, w: 110, h: 28, rank: 0, must: true }];
  assert.equal(M.layout(top, ENV).get('T').dot, true);
  // 아래 판 밑에 가려진 가게는 판을 세우지 않는다
  const hidden = [{ id: 'U', x: 200, y: 380, w: 110, h: 28, rank: 0, must: true }];
  assert.equal(M.layout(hidden, Object.assign({}, ENV, { bottom: 300 })).get('U').dot, true);
});

test('이름표: 꼭 보일 가게(문 연 가게, 내 예약)가 먼저 판을 얻는다', () => {
  const items = [{ id: 'X', x: 200, y: 200, w: 110, h: 28, rank: 0 }, { id: 'MINE', x: 205, y: 203, w: 110, h: 28, rank: 5, must: true }];
  const got = M.layout(items, ENV);
  assert.ok(!got.get('MINE').dot);
  assert.equal(got.get('X').dot, true);
});

test('이름표: 지난번 자리를 쓸 수 있으면 그대로 둔다(움직일 때 이리저리 뛰지 않는다)', () => {
  const items = [{ id: 'A', x: 200, y: 200, w: 110, h: 28, rank: 0, prev: 'tall-l' }];
  assert.equal(M.layout(items, ENV).get('A').side, 'tall-l');
  const again = M.layout(items, ENV);
  assert.equal(again.get('A').side, 'tall-l');
  // 판의 자리는 계산할 때마다 같다
  const many = [1, 2, 3, 4, 5, 6].map((i) => ({ id: 'S' + i, x: 150 + i * 12, y: 200 + (i % 2) * 20, w: 100, h: 28, rank: i }));
  const a = M.layout(many, ENV);
  const b = M.layout(many, ENV);
  many.forEach((it) => assert.deepEqual(a.get(it.id), b.get(it.id)));
});

test('이름표: 있던 판은 판을 지키고, 꼭 보일 것 중 맨 앞(내 예약)은 다른 판과 바꾸지 않는다', () => {
  // 좁은 휴대폰(320)에서 몰린 가게들: A는 내 예약, B와 C는 문 연 가게
  const env = Object.assign({}, ENV, { W: 320, H: 300, bottom: 300 });
  const base = [{ id: 'A', x: 160, y: 150, w: 119, h: 28, rank: -19, must: true }, { id: 'B', x: 175, y: 160, w: 131, h: 28, rank: -17, must: true },
    { id: 'C', x: 140, y: 165, w: 131, h: 28, rank: -16, must: true }, { id: 'D', x: 190, y: 150, w: 111, h: 28, rank: 5 }];
  const got = M.layout(base, env);
  assert.ok(!got.get('A').dot, '내 예약이 점으로 접혔다');
  check(base, env, got);
  // 있던 판(prev)은 같은 수의 판을 얻는 다른 배치보다 먼저다
  const two = [{ id: 'P', x: 200, y: 200, w: 110, h: 28, rank: 1 }, { id: 'Q', x: 203, y: 202, w: 110, h: 28, rank: 0 }];
  assert.equal(M.layout(two, ENV).get('P').dot, true);
  const kept = M.layout(two.map((it) => Object.assign({}, it, it.id === 'P' ? { prev: 'up' } : { dot: true })), ENV);
  assert.ok(!kept.get('P').dot, '있던 판이 점으로 접혔다');
});

test('이름표: 글자만 바뀌는 동안 지금 자리를 그대로 둘 수 있는지(holds)', () => {
  const a = { id: 'A', x: 100, y: 200, w: 110, h: 28, prev: 'up' };
  const b = { id: 'B', x: 300, y: 200, w: 110, h: 28, prev: 'up' };
  assert.equal(M.holds([a, b], ENV), true);
  // 판이 넓어져 다른 판에 닿으면 다시 골라야 한다
  assert.equal(M.holds([Object.assign({}, a, { w: 330 }), b], ENV), false);
  // 지도 가장자리에 잘리면 다시 골라야 한다
  assert.equal(M.holds([Object.assign({}, a, { x: 40 })], ENV), false);
  // 아직 자리가 없는 판, 단추에 닿는 판
  assert.equal(M.holds([Object.assign({}, a, { prev: '' })], ENV), false);
  assert.equal(M.holds([a], Object.assign({}, ENV, { blocks: [{ x0: 90, y0: 150, x1: 120, y1: 170 }] })), false);
  // 점으로 접힌 가게와 판이 없는 가게는 보지 않는다
  assert.equal(M.holds([Object.assign({}, a, { dot: true, prev: '' }), { id: 'Z', x: 5, y: 5, w: 0, h: 0 }], ENV), true);
});

test('길 이름: 이름표의 판이나 땅 점과 겹치는 자리에는 쓰지 않는다', () => {
  const tags = [{ x0: 100, y0: 100, x1: 200, y1: 128 }];
  assert.equal(M.labelFree({ x0: 150, y0: 110, x1: 260, y1: 122 }, tags), false);
  assert.equal(M.labelFree({ x0: 202, y0: 110, x1: 260, y1: 122 }, tags, 3), false);
  assert.equal(M.labelFree({ x0: 210, y0: 110, x1: 260, y1: 122 }, tags, 3), true);
});

test('휴대폰 보고서의 띠 지도: 점으로 접힌 가게가 빈 흰 판이 되지 않는다', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/map.css'), 'utf8');
  // 보고서에서 판을 흰색으로 칠하는 규칙은 점으로 접힌 가게를 빼야 한다
  css.split('}').forEach((rule) => {
    const [sel, body] = rule.split('{');
    if (!body || !/background/.test(body) || !/data-phase="report"/.test(sel || '')) return;
    sel.split(',').filter((s) => /\.pin-shop/.test(s)).forEach((s) => assert.ok(/:not\(\.is-dot\)|is-dot/.test(s), '보고서 규칙이 점에도 판을 칠한다: ' + s.trim()));
  });
  assert.match(css, /\.map-pins \.pin-shop\.is-dot \{[^}]*background: none/);
  // 휴대폰 보고서에서는 모든 가게가 그림 없는 땅 점이다(판이 하나도 없다)
  const items = 'ABCDEFGH'.split('').map((id, i) => ({ id, x: 150 + i * 6, y: 90 + (i % 3) * 5, w: 0, h: 0, rank: i, must: true }));
  const got = M.layout(items, Object.assign({}, ENV, { H: 150, bottom: 150 }));
  items.forEach((it) => assert.equal(got.get(it.id).dot, true));
});

test('찾기와의 약속: null이면 아무것도 바꾸지 않고, 배열이면 나머지 가게를 흐리게 한다', () => {
  assert.equal(V.found(undefined), null);
  assert.equal(V.found({}), null);
  assert.equal(V.found({ matches: () => null }), null);
  assert.equal(V.found({ matches() { throw new Error('x'); } }), null);
  assert.equal(V.found({ matches: () => 'A' }), null);
  assert.deepEqual(V.found({ matches: () => ['D', 'A'] }), ['D', 'A']);
  assert.equal(V.dimOf('A', null), '');
  assert.equal(V.dimOf('A', ['D', 'A']), 'match');
  assert.equal(V.dimOf('B', ['D', 'A']), 'dim');
  assert.equal(V.dimOf('B', []), 'dim');
  const css = fs.readFileSync(path.join(ROOT, 'css/map.css'), 'utf8');
  assert.match(css, /\.pin-shop\.is-dim \{ opacity: \.35; \}/);
  assert.doesNotMatch(css, /transition:\s*all/);
});

// ---------- 시작과 물러서기: 아주 작은 가짜 화면에서 js/map.js를 돌린다 ----------
function el(tag) {
  const kids = [];
  const e = {
    tag, className: '', hidden: false, textContent: '', offsetWidth: 0, offsetHeight: 0, width: 0, height: 0, parentNode: null,
    style: { setProperty() {}, transform: '', visibility: '', backgroundColor: '' }, dataset: {},
    classList: { _s: new Set(), toggle(c, on) { if (on) this._s.add(c); else this._s.delete(c); }, add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, querySelector() { return null; },
    append(...k) { k.forEach((x) => { x.parentNode = e; kids.push(x); }); }, prepend(x) { x.parentNode = e; kids.unshift(x); }, appendChild(x) { e.append(x); }, remove() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }),
    getContext: () => new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 40 }) : k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } }),
    kids
  };
  return e;
}
function world(search, scene) {
  const frames = [];
  const timers = [];
  const ctx = {
    console, Math, JSON, Map, Set, Proxy, performance, URLSearchParams,
    window: { location: { search }, devicePixelRatio: 1, innerHeight: 900 },
    document: { createElement: el, addEventListener() {}, hidden: false },
    requestAnimationFrame(fn) { frames.push(fn); return frames.length; },
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {},
    Path2D: class { moveTo() {} lineTo() {} closePath() {} rect() {} }
  };
  vm.createContext(ctx);
  ctx.Alley = { place: { bounds: (d) => ({ x0: d.w, y0: d.n, x1: d.e, y1: d.s }) }, city: { prepare: () => ({}), draw: () => {} } };
  if (scene) ctx.Alley.scene3d = scene;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/map.js'), 'utf8'), ctx, { filename: 'js/map.js' });
  const host = el('div');
  const map = ctx.Alley.map.mount(host, { center() {}, radius() {}, radiusEnd() {}, moved() {} });
  map.show({ w: -500, n: -500, e: 500, s: 500, roads: [], bld: [], st: [], dong: [], water: [], green: [], rail: [] });
  // 한 장을 그린다(대기 중인 그림과 타이머를 차례로)
  const run = (n) => { for (let i = 0; i < (n || 1); i += 1) { const f = frames.splice(0); f.forEach((fn) => fn(performance.now())); const t = timers.splice(0); t.forEach((fn) => fn()); } };
  return { host, map, run };
}
function fakeScene(log) {
  return {
    create(host, data, o) {
      log.push('create');
      const api = { tier: 'low', step() {}, reduce() {}, lamps() {}, rest() {}, draw() { log.push('draw3d'); return false; }, dispose() { log.push('dispose'); } };
      log.o = o;
      return api;
    }
  };
}

test('시작: 첫 장은 평면 지도로 바로 그리고, 3D는 그 그림이 나간 뒤에 세운다', () => {
  const log = [];
  const w = world('', fakeScene(log));
  assert.equal(w.host.dataset.map, 'starting');
  w.run(1);
  assert.deepEqual(log, [], '첫 장에서 3D를 세우면 그동안 지도가 비어 보인다');
  w.run(3);
  assert.ok(log.includes('create'));
  assert.equal(w.host.dataset.map, '3d');
  assert.equal(w.map.mode, '3d');
});

test('물러서기: ?map=2d, 3D 파일이 없을 때, WebGL이 없을 때, 그림판을 잃었을 때 모두 평면 지도가 남는다', () => {
  const flag = world('?map=2d', fakeScene([]));
  assert.equal(flag.host.dataset.map, '2d', '?map=2d는 처음부터 평면 지도다');
  flag.run(4);
  assert.equal(flag.map.mode, '2d');

  const none = world('', null);
  none.run(4);
  assert.equal(none.host.dataset.map, '2d');
  assert.equal(none.map.why, 'no-scene');

  const noGl = world('', { create(host, data, o) { o.onFail('no-webgl2'); return null; } });
  noGl.run(4);
  assert.equal(noGl.host.dataset.map, '2d');
  assert.equal(noGl.map.why, 'no-webgl2');

  const log = [];
  const lost = world('', fakeScene(log));
  lost.run(4);
  assert.equal(lost.host.dataset.map, '3d');
  log.o.onFail('context-lost');
  assert.equal(lost.host.dataset.map, '2d');
  assert.equal(lost.host.dataset.why, 'context-lost');
  assert.ok(log.includes('dispose'));
  lost.run(3);
  assert.equal(lost.map.mode, '2d');
  // 단계가 바뀌어도 평면 지도로 그린다
  ['condition', 'pledge', 'result', 'report'].forEach((p) => { lost.map.light(p); lost.run(2); assert.equal(lost.host.dataset.map, '2d'); });
});
