// js/alley.js 시험. 명세 2.2의 이야기와, 무작위 골목을 전부 뒤져 본 답과의 비교.
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/brand.js');
const C = require('../js/copy.js');
require('../js/engine.js');
const S = require('../js/suggest.js');
const L = require('../js/alley.js');

// ---------- 도구 ----------
function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.values(o).forEach(deepFreeze);
  }
  return o;
}
// 같은 씨앗이면 같은 수열을 주는 난수
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

const pledgeStage = () => L.setRole(L.create(), 'guest');
const openIds = (s) => L.judge(s).open;

// 무작위 골목: 7곳이나 8곳, 조건과 가상 손님과 실제 예약을 섞는다. 가게마다 약 70%는 예약이 찬다
function randomState(r, opts) {
  const o = Object.assign({ shortMax: 20, kLow: 4 }, opts);
  const base = pledgeStage();
  let shops = base.shops.map((s) => {
    const m = int(r, 1, 20);
    const short = r() < 0.7 ? -int(r, 0, 3) : int(r, 1, o.shortMax);
    return Object.assign({}, s, { k: int(r, o.kLow, 7), m, crowd: Math.max(0, Math.min(30, m - short)) });
  });
  if (r() < 0.5) shops.splice(int(r, 1, shops.length - 1), 1);
  const pledges = {};
  const visitors = int(r, 0, 6);
  for (let i = 0; i < visitors; i += 1) pledges['v' + i] = shops[int(r, 0, shops.length - 1)].id;
  return Object.assign({}, base, { shops, pledges });
}

// 모든 부분집합을 뒤져 가장 큰 '안정한' 가게 묶음을 찾는다 (모두 예약 m 이상, 묶음 안의 다른 가게 수 k 이상)
function bruteStable(shops, cnt) {
  let best = [];
  for (let mask = 0; mask < 1 << shops.length; mask += 1) {
    const set = shops.filter((_, i) => mask & (1 << i));
    if (set.length <= best.length) continue;
    if (set.every((s) => cnt[s.id] >= s.m && set.length - 1 >= s.k)) best = set;
  }
  return best.map((s) => s.id);
}

// 5곳 이상이 열리는 가장 적은 추가 예약 수: 모든 묶음을 뒤진다
function bruteCheapest(shops, cnt) {
  let best = null;
  for (let mask = 0; mask < 1 << shops.length; mask += 1) {
    const set = shops.filter((_, i) => mask & (1 << i));
    if (set.length < 5 || !set.every((s) => set.length - 1 >= s.k)) continue;
    const total = set.reduce((sum, s) => sum + Math.max(0, s.m - cnt[s.id]), 0);
    if (best === null || total < best) best = total;
  }
  return best;
}

// 추가 예약을 total건 나누는 모든 방법
function* spreads(n, total) {
  if (n === 1) { yield [total]; return; }
  for (let i = 0; i <= total; i += 1) for (const rest of spreads(n - 1, total - i)) yield [i].concat(rest);
}

function withExtra(state, extra) {
  const pledges = Object.assign({}, state.pledges);
  state.shops.forEach((s, i) => { for (let j = 0; j < extra[i]; j += 1) pledges['x' + s.id + j] = s.id; });
  return Object.assign({}, state, { pledges });
}

// ---------- 2.2의 이야기 ----------
test('처음 상태', () => {
  const s = L.create();
  assert.equal(s.v, 1);
  assert.equal(s.phase, 'intro');
  assert.equal(s.role, 'shop');
  assert.deepEqual(s.my, { trade: 'cafe', big: false, stayer: 'owner', people: 1, ticket: null, costRate: null, own: false, mTouched: false });
  assert.deepEqual(s.pledges, {});
  assert.equal(s.result, null);
  assert.equal(s.payments, null);
  const want = { A: ['cafe', 36, 0, 4, 10, 9, true], B: ['dessert', 65, 0, 4, 10, 11, false], C: ['goods', 80, 0, 4, 8, 8, false],
    D: ['cafe', 98, 0, 4, 10, 12, false], E: ['dessert', 48, 1, 4, 10, 10, false], F: ['food', 72, 1, 4, 6, 3, false],
    G: ['goods', 90, 1, 4, 10, 6, false], H: ['cafe', 122, 1, 6, 10, 11, false] };
  assert.deepEqual(s.shops.map((x) => x.id), Object.keys(want));
  for (const x of s.shops) assert.deepEqual([x.trade, x.x, x.side, x.k, x.m, x.crowd, x.mine], want[x.id], x.id);
  assert.notEqual(L.create().shops, L.create().shops);
});

test('손님이 없으면 아무 데도 안 켜진다: F, G, A가 먼저, 다음 H, 그다음 나머지', () => {
  const j = L.judge(pledgeStage());
  assert.equal(j.lit, false);
  assert.deepEqual(j.open, []);
  assert.deepEqual(j.rounds.map((r) => r.failed.map((f) => f.id).sort()), [['A', 'F', 'G'], ['H'], ['B', 'C', 'D', 'E']]);
  assert.deepEqual(j.off.A, { round: 1, reason: 'pledges', have: 9, need: 10 });
  assert.deepEqual(j.off.F, { round: 1, reason: 'pledges', have: 3, need: 6 });
  assert.deepEqual(j.off.G, { round: 1, reason: 'pledges', have: 6, need: 10 });
  assert.deepEqual(j.off.H, { round: 2, reason: 'shops', have: 4, need: 6 });
  assert.deepEqual(j.off.B, { round: 3, reason: 'shops', have: 3, need: 4 });
  assert.deepEqual(j.rounds[0].on, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  assert.deepEqual(j.rounds[2].on, ['B', 'C', 'D', 'E']);
});

test('A에 예약 한 건이면 정확히 A B C D E가 열리고 F, G(예약), H(이웃 6곳 중 5곳)는 못 연다', () => {
  const s = L.pledge(pledgeStage(), 'me', 'A');
  const j = L.judge(s);
  assert.equal(j.lit, true);
  assert.deepEqual(j.open, ['A', 'B', 'C', 'D', 'E']);
  assert.equal(j.off.F.reason, 'pledges');
  assert.equal(j.off.G.reason, 'pledges');
  assert.deepEqual(j.off.H, { round: 2, reason: 'shops', have: 5, need: 6 });
  assert.deepEqual(j.rounds[j.rounds.length - 1], { n: 3, on: ['A', 'B', 'C', 'D', 'E'], failed: [] });
  assert.equal(L.shortReason(j.off.H), '이웃 1곳 부족');
  assert.equal(L.longReason(j.off.H), '이웃 6곳이 필요한데 5곳만 남았어요');
  assert.equal(L.shortReason(j.off.F), '예약 3건 부족');
  assert.equal(L.longReason(j.off.F), '예약 6건이 필요한데 3건 모였어요');
});

test('A+1과 F+3이면 H까지 일곱 곳이 열린다', () => {
  let s = L.pledge(pledgeStage(), 'me', 'A');
  s = L.addCrowd(s, 'F', 3);
  const j = L.judge(s);
  assert.deepEqual(j.open, ['A', 'B', 'C', 'D', 'E', 'F', 'H']);
  assert.deepEqual(Object.keys(j.off), ['G']);
  // 손님 세 명이 직접 눌러도 같다
  let t = L.pledge(pledgeStage(), 'me', 'A');
  for (const v of ['p1', 'p2', 'p3']) t = L.pledge(t, v, 'F');
  assert.deepEqual(openIds(t), j.open);
});

test('closest: 처음에는 A에 1건, 켜진 뒤에는 0건', () => {
  const s = pledgeStage();
  assert.deepEqual(L.closest(s), { total: 1, adds: [{ id: 'A', n: 1 }], open: 5, ids: ['A', 'B', 'C', 'D', 'E'] });
  assert.deepEqual(L.closest(L.pledge(s, 'me', 'A')), { total: 0, adds: [], open: 5 });
  const off = L.setCondition(L.setPhase(L.create(), 'condition'), { k: 7 });
  const far = Object.assign({}, L.setRole(off, 'guest'));
  far.shops = far.shops.map((x) => Object.assign({}, x, { k: 7 }));
  // 8곳 모두 이웃 7곳을 원하면 모두 예약을 채워야 한다
  const all = L.closest(far);
  assert.equal(all.open, 8);
  assert.equal(all.total, 1 + 3 + 4);
  const none = Object.assign({}, far, { shops: far.shops.filter((x) => x.id !== 'H') });
  assert.equal(L.closest(none), null);
});

test('helps: 이 예약이면 5곳이 켜져요', () => {
  const s = pledgeStage();
  assert.equal(L.helps(s, 'A', 'me'), 5);
  for (const id of ['B', 'C', 'D', 'E', 'F', 'G', 'H']) assert.equal(L.helps(s, id, 'me'), 0, id);
  const mine = L.pledge(s, 'me', 'A');
  assert.equal(L.helps(mine, 'A', 'me'), 0);
  // A에서 빼서 다른 곳으로 옮기면 오히려 꺼진다
  assert.equal(L.helps(mine, 'B', 'me'), 0);
  // 다른 손님은 F를 채워 가는 중: 두 건이 모이고 세 번째가 H까지 켠다
  let f = L.pledge(L.pledge(mine, 'p1', 'F'), 'p2', 'F');
  assert.equal(L.helps(f, 'F', 'p3'), 7);
  assert.equal(L.helps(f, 'G', 'p3'), 0);
});

test('업종마다 제안값으로 같은 이야기가 된다', () => {
  const cases = [
    [{ trade: 'cafe' }, 10, '카페 A'],
    [{ trade: 'cafe', big: true, stayer: 'staff' }, 17, '카페 A'],
    [{ trade: 'cafe', people: 2 }, 17, '카페 A'],
    [{ trade: 'dessert' }, 10, '디저트 A'],
    [{ trade: 'food' }, 4, '식당 A'],
    [{ trade: 'food', big: true, stayer: 'staff' }, 7, '식당 A'],
    [{ trade: 'goods', ticket: 20000, costRate: 0.5 }, 7, '소품점 A'],
    [{ trade: 'goods', ticket: 6000, costRate: 0.5 }, 20, '소품점 A']
  ];
  for (const [patch, sug, name] of cases) {
    let s = L.setMy(L.setPhase(L.create(), 'condition'), patch);
    const a = L.shopOf(s, 'A');
    assert.equal(S.calc(s.my).pledges, sug, name);
    assert.equal(a.trade, s.my.trade);
    assert.equal(a.m, sug);
    assert.equal(a.crowd, sug - 1);
    assert.equal(L.label(a), name);
    s = L.setRole(s, 'guest');
    assert.equal(s.phase, 'pledge');
    assert.deepEqual(openIds(s), [], name + ' 손님 없이');
    s = L.pledge(s, 'me', 'A');
    assert.deepEqual(openIds(s), ['A', 'B', 'C', 'D', 'E'], name + ' 한 건');
    s = L.addCrowd(s, 'F', 3);
    assert.equal(openIds(s).length, 7, name + ' F+3');
  }
});

test('소품점은 두 값이 들어오기 전에는 가상 예약을 채우지 않는다', () => {
  let s = L.setPhase(L.create(), 'condition');
  s = L.setMy(s, { trade: 'food' });
  assert.deepEqual([L.shopOf(s, 'A').m, L.shopOf(s, 'A').crowd, s.my.people], [4, 3, 2]);
  s = L.setMy(s, { trade: 'goods' });
  assert.deepEqual([L.shopOf(s, 'A').m, L.shopOf(s, 'A').crowd, L.shopOf(s, 'A').trade, s.my.people], [4, 0, 'goods', 1]);
  s = L.setMy(s, { ticket: 20000 });
  assert.equal(L.shopOf(s, 'A').m, 4);
  s = L.setMy(s, { costRate: 0.5 });
  assert.deepEqual([L.shopOf(s, 'A').m, L.shopOf(s, 'A').crowd], [7, 6]);
  // 범위 밖의 값이나 빈 칸은 '아직 없음'
  s = L.setMy(s, { ticket: 50 });
  assert.equal(s.my.ticket, null);
  assert.deepEqual([L.shopOf(s, 'A').m, L.shopOf(s, 'A').crowd], [7, 0]);
  s = L.setMy(s, { ticket: 20000, costRate: NaN });
  assert.equal(s.my.costRate, null);
  assert.equal(L.setMy(s, { ticket: '20000' }), s);
});

test('잘못된 입력과 한도 초과는 역할 전환·시간표·브라우저 기록으로도 건너뛸 수 없다', () => {
  for (const patch of [{}, { ticket: 999, costRate: 0.5 }, { ticket: 3000, costRate: 0.96 },
    { ticket: 3000, costRate: 0.5 }, { ticket: 5000, costRate: 0.6 }]) {
    const s = L.setMy(L.setPhase(L.create(), 'condition'), { trade: 'goods', ...patch });
    assert.equal(L.setRole(s, 'guest'), s);
    assert.equal(L.useSuggestion(s), s);
    for (const phase of ['pledge', 'result', 'report']) {
      assert.equal(L.setPhase(s, phase), s);
      assert.equal(L.revisit(s, { phase, role: 'guest' }, true), s);
    }
    assert.equal(L.shopOf(s, 'A').crowd, 0);
    assert.equal(L.setRole(L.setMy(s, { ticket: 6000, costRate: 0.5 }), 'guest').phase, 'pledge');
  }
});

test('16시 설정을 바꾸면 이전 밤 예약은 종료하지만 단순 재방문과 17시 낮추기는 보존한다', () => {
  const pledged = L.pledge(pledgeStage(), 'me', 'A');
  const s = L.revisit(pledged, { phase: 'condition', role: 'shop' }, true);
  assert.equal(L.setRole(s, 'guest').pledges.me, 'A');
  assert.equal(L.setCondition(pledged, { m: 7 }).pledges.me, 'A');
  assert.equal(L.setCondition(s, { m: 10 }).pledges.me, 'A');
  for (const changed of [L.setMy(s, { trade: 'food' }), L.setMy(s, { people: 2 }),
    L.setCondition(s, { m: 11 }), L.setCondition(s, { k: 7 })]) {
    assert.deepEqual(changed.pledges, {});
    assert.equal(changed.result, null);
    assert.equal(changed.payments, null);
    assert.deepEqual(L.restore(changed).pledges, {});
  }
  const food = L.setRole(L.setMy(s, { trade: 'food' }), 'guest');
  assert.equal(L.count(food, 'A'), 3);
  assert.equal(pledged.pledges.me, 'A');
});

test('setMy: 업종을 바꾸면 기본 인원, 손댄 예약 조건은 그대로', () => {
  let s = L.setPhase(L.create(), 'condition');
  s = L.setMy(s, { trade: 'food' });
  assert.equal(s.my.people, 2);
  s = L.setMy(s, { trade: 'cafe' });
  assert.equal(s.my.people, 1);
  s = L.setMy(s, { trade: 'food', people: 1 });
  assert.equal(s.my.people, 1);
  assert.equal(L.setMy(s, { trade: 'food' }), s);
  s = L.setCondition(s, { m: 12 });
  assert.equal(s.my.mTouched, true);
  s = L.setMy(s, { trade: 'cafe' });
  assert.deepEqual([L.shopOf(s, 'A').m, L.shopOf(s, 'A').crowd], [12, 9]);
  s = L.useSuggestion(s);
  assert.equal(s.my.mTouched, false);
  assert.equal(L.shopOf(s, 'A').m, 10);
  assert.equal(L.useSuggestion(s), s);
  // 16시가 지나면 업종을 바꿀 수 없다
  const p = L.setPhase(s, 'pledge');
  assert.equal(L.setMy(p, { trade: 'food' }), p);
  assert.equal(L.useSuggestion(L.setPhase(s, 'intro')).phase, 'intro');
  const intro = L.setMy(L.create(), { trade: 'dessert' });
  assert.equal(L.shopOf(intro, 'A').trade, 'dessert');
});

test('setCondition: 16시 전에는 범위 안에서 자유롭게, 예약 단계에서는 낮추기만', () => {
  let s = L.setPhase(L.create(), 'condition');
  s = L.setCondition(s, { k: 7, m: 20 });
  assert.deepEqual([L.shopOf(s, 'A').k, L.shopOf(s, 'A').m, s.my.mTouched], [7, 20, true]);
  for (const bad of [{ k: 3 }, { k: 8 }, { m: 0 }, { m: 21 }, { k: 5.5 }, { m: '5' }, { k: NaN }, {}]) assert.equal(L.setCondition(s, bad), s);
  const k5 = L.setCondition(L.create(), { k: 5 });
  assert.equal(k5.my.mTouched, false);
  let p = L.setPhase(s, 'pledge');
  assert.equal(L.setCondition(p, { k: 7 }), p);
  assert.equal(L.setCondition(p, { m: 20 }), p);
  p = L.setCondition(p, { k: 5, m: 8 });
  assert.deepEqual([L.shopOf(p, 'A').k, L.shopOf(p, 'A').m], [5, 8]);
  assert.equal(L.setCondition(p, { k: 6 }), p);
  const r = L.setPhase(p, 'result');
  assert.equal(L.setCondition(r, { k: 4, m: 1 }), r);
});

test('단계와 역할', () => {
  let s = L.create();
  assert.equal(L.setPhase(s, 'intro'), s);
  assert.equal(L.setPhase(s, 'nope'), s);
  const g = L.setRole(L.setPhase(s, 'condition'), 'guest');
  assert.deepEqual([g.phase, g.role], ['pledge', 'guest']);
  assert.equal(L.setRole(g, 'shop').phase, 'pledge');
  s = L.setPhase(L.pledge(g, 'me', 'A'), 'result');
  assert.equal(s.result.lit, true);
  assert.deepEqual(s.result, L.judge(s));
  assert.equal(L.setRole(s, 'shop').phase, 'result');
  const back = L.setPhase(s, 'pledge');
  assert.equal(back.result, null);
  assert.equal(back.pledges.me, 'A');
  const rep = L.setPhase(s, 'report');
  assert.deepEqual(rep.result, s.result);
  // 소개에서 바로 실제 기록을 보러 가면 가상의 밤은 없다
  const direct = L.setPhase(L.create(), 'report');
  assert.equal(direct.result, null);
  assert.equal(direct.phase, 'report');
  assert.deepEqual(L.setPhase(direct, 'result').result, L.judge(direct));
  // 다른 단계에서 오면 예전처럼 판정한다
  for (const from of ['condition', 'pledge', 'result']) {
    const before = from === 'condition' ? L.setPhase(L.create(), 'condition') : L.setPhase(L.setRole(L.create(), 'guest'), from);
    const after = L.setPhase(before, 'report');
    assert.ok(after.result, from);
    assert.deepEqual(after.result, L.judge(after), from);
  }
});

test('예약은 예약 단계에서만, 한 사람이 한 곳만', () => {
  const s = pledgeStage();
  assert.equal(L.pledge(L.create(), 'me', 'A').pledges.me, undefined);
  let t = L.pledge(s, 'me', 'A');
  assert.equal(L.count(t, 'A'), 10);
  t = L.pledge(t, 'me', 'B');
  assert.equal(L.count(t, 'A'), 9);
  assert.equal(L.count(t, 'B'), 12);
  assert.equal(L.pledge(t, 'me', 'B'), t);
  assert.equal(L.pledge(t, 'me', 'Z'), t);
  t = L.cancel(t, 'me');
  assert.deepEqual(L.counts(t), L.counts(s));
  assert.equal(L.cancel(t, 'me'), t);
  t = L.pledge(L.pledge(s, 'me', 'A'), 'me', null);
  assert.deepEqual(t.pledges, {});
  const r = L.setPhase(L.pledge(s, 'me', 'A'), 'result');
  assert.equal(L.cancel(r, 'me'), r);
  assert.equal(L.pledge(r, 'me', 'B'), r);
});

test('한 손님이 두 예약을 가질 수 없다 (무작위 3,000번)', () => {
  const r = rng(7);
  let s = pledgeStage();
  const ids = s.shops.map((x) => x.id);
  const crowd = L.counts(s);
  for (let i = 0; i < 3000; i += 1) {
    const v = 'v' + int(r, 0, 9);
    s = r() < 0.2 ? L.cancel(s, v) : L.pledge(s, v, ids[int(r, 0, ids.length - 1)]);
    const real = Object.keys(s.pledges).length;
    const sum = ids.reduce((acc, id) => acc + L.count(s, id) - crowd[id], 0);
    assert.equal(sum, real);
    assert.ok(real <= 10);
  }
});

test('addCrowd: 예약 단계에서만, 0~30', () => {
  const s = pledgeStage();
  assert.equal(L.shopOf(L.addCrowd(s, 'F', 100), 'F').crowd, 30);
  assert.equal(L.shopOf(L.addCrowd(s, 'F', -100), 'F').crowd, 0);
  assert.equal(L.addCrowd(s, 'F', 0), s);
  assert.equal(L.addCrowd(s, 'F', 1.5), s);
  assert.equal(L.addCrowd(s, 'Q', 1), s);
  const c = L.setPhase(s, 'condition');
  assert.equal(L.addCrowd(c, 'F', 1), c);
});

test('crowdAt: 정수, 줄지 않음, 양 끝이 정확, 가게마다 다른 빠르기, 실제 예약은 위에 더한다', () => {
  let s = L.pledge(pledgeStage(), 'me', 'A');
  const end = L.counts(s);
  assert.deepEqual(L.crowdAt(s, 1), end);
  assert.deepEqual(L.crowdAt(s, 0), { A: 1, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0, H: 0 });
  let prev = L.crowdAt(s, 0);
  for (let i = 1; i <= 1000; i += 1) {
    const now = L.crowdAt(s, i / 1000);
    for (const id of Object.keys(end)) {
      assert.ok(Number.isInteger(now[id]));
      assert.ok(now[id] >= prev[id], id + ' ' + i);
      assert.ok(now[id] <= end[id]);
    }
    prev = now;
  }
  const even = Object.assign({}, s, { shops: s.shops.map((x) => Object.assign({}, x, { crowd: 20 })) });
  const mid = Object.values(L.crowdAt(even, 0.5));
  assert.ok(new Set(mid).size >= 4, mid.join(','));
  assert.deepEqual(L.crowdAt(s, -3), L.crowdAt(s, 0));
  assert.deepEqual(L.crowdAt(s, 7), end);
  assert.deepEqual(L.crowdAt(s, NaN), end);
  assert.deepEqual(L.crowdAt(s, undefined), end);
});

test('judge는 가장 큰 안정한 묶음과 같고 차수 기록이 맞다 (무작위 3,000곳 골목)', () => {
  const r = rng(2026);
  let lit = 0;
  for (let i = 0; i < 3000; i += 1) {
    const s = randomState(r, { kLow: i % 2 ? 4 : 0, shortMax: i % 3 ? 4 : 12 });
    const cnt = L.counts(s);
    const j = L.judge(s);
    const stable = bruteStable(s.shops, cnt);
    assert.equal(j.lit, stable.length >= 5);
    assert.deepEqual(j.open, j.lit ? stable : []);
    if (j.lit) lit += 1;
    // 차수: 처음엔 모두, 다음 차수는 앞 차수에서 떨어진 가게를 뺀 것
    let on = s.shops.map((x) => x.id);
    j.rounds.forEach((round, n) => {
      assert.equal(round.n, n + 1);
      assert.deepEqual(round.on, on);
      for (const f of round.failed) {
        const shop = L.shopOf(s, f.id);
        assert.ok(f.have < f.need, JSON.stringify(f));
        if (f.reason === 'pledges') assert.deepEqual([f.have, f.need], [cnt[f.id], shop.m]);
        else assert.deepEqual([f.have, f.need], [on.length - 1, shop.k]);
        assert.deepEqual(j.off[f.id], { round: n + 1, reason: f.reason, have: f.have, need: f.need });
      }
      on = on.filter((id) => !round.failed.some((f) => f.id === id));
    });
    const last = j.rounds[j.rounds.length - 1];
    if (stable.length) assert.deepEqual(last.failed, []);
    else if (last) assert.ok(last.failed.length > 0);
    assert.deepEqual(on, stable);
    // 모든 가게는 남았거나 off에 정확히 한 번
    for (const x of s.shops) assert.notEqual(stable.includes(x.id), x.id in j.off);
    assert.equal(Object.keys(j.off).length + stable.length, s.shops.length);
  }
  assert.ok(lit > 300 && lit < 2700, 'lit ' + lit);
});

test('closest는 모든 묶음을 뒤진 답과 같고, 그만큼 더하면 정말 켜진다 (무작위 500곳)', () => {
  const r = rng(31);
  let checked = 0, nulls = 0;
  for (let i = 0; i < 500; i += 1) {
    const s = randomState(r, { shortMax: i % 2 ? 3 : 8 });
    const cnt = L.counts(s);
    const c = L.closest(s);
    const brute = bruteCheapest(s.shops, cnt);
    if (L.judge(s).lit) { assert.deepEqual(c, { total: 0, adds: [], open: L.judge(s).open.length }); continue; }
    if (brute === null) { assert.equal(c, null); nulls += 1; continue; }
    assert.equal(c.total, brute);
    assert.equal(c.adds.reduce((a, x) => a + x.n, 0), c.total);
    assert.ok(c.adds.every((x) => x.n > 0 && L.shopOf(s, x.id)));
    const extra = s.shops.map((x) => (c.adds.find((a) => a.id === x.id) || { n: 0 }).n);
    const after = L.judge(withExtra(s, extra));
    assert.equal(after.lit, true);
    assert.equal(c.open, after.open.length);
    assert.ok(c.adds.every((a) => after.open.includes(a.id)));
    checked += 1;
  }
  assert.ok(checked > 200, 'checked ' + checked);
  assert.ok(nulls > 0, 'nulls ' + nulls);
});

test('closest의 수보다 적은 추가 예약으로는 어떻게 나눠도 안 켜진다 (모든 나눔, 60곳)', () => {
  const r = rng(99);
  let done = 0;
  while (done < 60) {
    const s = randomState(r, { shortMax: 3 });
    const c = L.closest(s);
    if (!c || c.total === 0 || c.total > 5) continue;
    for (let total = 0; total < c.total; total += 1) {
      for (const extra of spreads(s.shops.length, total)) assert.equal(L.judge(withExtra(s, extra)).lit, false);
    }
    let found = false;
    for (const extra of spreads(s.shops.length, c.total)) if (L.judge(withExtra(s, extra)).lit) { found = true; break; }
    assert.ok(found);
    done += 1;
  }
});

test('closest: 같은 합이면 더 많은 가게가 여는 쪽', () => {
  let s = pledgeStage();
  // F, G, H가 예약은 찼지만 8곳 모두를 원하면: A 한 건으로 5곳(t=5)이든 8곳(t=8)이든 합은 1건이다
  s = L.addCrowd(L.addCrowd(s, 'F', 3), 'G', 4);
  s = Object.assign({}, s, { shops: s.shops.map((x) => (['F', 'G', 'H'].includes(x.id) ? Object.assign({}, x, { k: 7 }) : x)) });
  assert.equal(L.judge(s).lit, false);
  assert.deepEqual(L.closest(s), { total: 1, adds: [{ id: 'A', n: 1 }], open: 8, ids: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] });
});

test('helps는 손으로 판정해 본 것과 같다 (무작위 400곳 x 가게 x 손님)', () => {
  const r = rng(5);
  for (let i = 0; i < 400; i += 1) {
    const s = randomState(r, { shortMax: 3 });
    const before = L.judge(s).open.length;
    for (const v of ['v0', 'v1', 'new']) {
      for (const x of s.shops) {
        const moved = Object.assign({}, s, { pledges: Object.assign({}, s.pledges, { [v]: x.id }) });
        const after = L.judge(moved).open.length;
        const want = s.pledges[v] === x.id ? 0 : after > before ? after : 0;
        assert.equal(L.helps(s, x.id, v), want);
      }
    }
  }
});

test('recommend: 가까운 순서, 거리, 시간', () => {
  const s = L.pledge(pledgeStage(), 'me', 'C');
  const out = L.recommend(s, 'me');
  assert.deepEqual(out.map((x) => x.id), s.shops.slice().sort((a, b) => a.x - b.x).map((x) => x.id));
  for (const row of out) {
    const shop = L.shopOf(s, row.id);
    assert.equal(row.distance % 5, 0);
    assert.ok(row.distance >= 5 && Math.abs(row.distance - shop.x) <= 2.5);
    assert.equal(row.minutes, Math.max(1, Math.round(row.distance / 67)));
    assert.equal(row.label, L.label(shop));
    assert.equal(row.count, L.count(s, row.id));
    assert.equal(row.m, shop.m);
    assert.equal(row.missing, Math.max(0, shop.m - row.count));
    assert.equal(row.helps, L.helps(s, row.id, 'me'));
    assert.equal(row.mine, row.id === 'C');
  }
  const r1 = L.recommend(pledgeStage(), 'me');
  assert.deepEqual(r1.map((x) => [x.id, x.distance, x.minutes]).filter((x) => 'ADH'.includes(x[0])), [['A', 35, 1], ['D', 100, 1], ['H', 120, 2]]);
  assert.deepEqual(r1.filter((x) => x.helps).map((x) => [x.id, x.helps]), [['A', 5]]);
});

test('알림: 가게와 손님, 켜진 밤과 꺼진 밤', () => {
  const N = C.notice;
  const dark = L.setPhase(L.pledge(pledgeStage(), 'me', 'F'), 'result');
  assert.deepEqual(L.notice(dark, 'shop'), { title: N.shopPledges.title, body: N.shopPledges.body(1) });
  assert.deepEqual(L.notice(dark, 'guest', 'me'), { title: '식당 F는 오늘 늦게 열지 않아요', body: '예약이 2건 모자랐어요. ' + N.openNone });
  assert.deepEqual(L.notice(dark, 'guest', 'nobody'), { title: N.guestNone.title, body: N.openNone });
  let lit = L.pledge(pledgeStage(), 'me', 'A');
  lit = L.pledge(lit, 'h', 'H');
  lit = L.setPhase(lit, 'result');
  assert.deepEqual(L.notice(lit, 'shop'), { title: N.shopOpen.title, body: '예약 10건이 모였고 이웃 4곳이 함께 열어요.' });
  assert.deepEqual(L.notice(lit, 'guest', 'me'), { title: '카페 A가 23시 30분까지 열어요', body: N.guestOpen.body });
  assert.deepEqual(L.notice(lit, 'guest', 'h'), { title: '카페 H는 오늘 늦게 열지 않아요',
    body: '함께 열 이웃이 모자랐어요. 오늘 늦게 여는 곳: 카페 A, 디저트 B, 소품점 C, 카페 D, 디저트 E' });
  // 내 가게가 예약은 찼지만 이웃이 모자란 밤
  let alone = L.setCondition(L.setPhase(L.create(), 'condition'), { k: 7 });
  alone = L.setPhase(L.pledge(L.setRole(alone, 'guest'), 'me', 'A'), 'result');
  assert.deepEqual(L.notice(alone, 'shop'), { title: N.shopShops.title, body: N.shopShops.body });
  assert.deepEqual(L.notice(alone, 'nonsense'), L.notice(Object.assign({}, alone, { role: 'guest' }), 'guest'));
});

test('night: 보고서 숫자', () => {
  let s = L.setPhase(L.pledge(pledgeStage(), 'me', 'A'), 'report');
  let n = L.night(s);
  assert.deepEqual(n.open, ['카페 A', '디저트 B', '소품점 C', '카페 D', '디저트 E']);
  assert.equal(n.openCount, 5);
  assert.equal(n.pledgesTotal, 71);
  // 그중 문 연 다섯 곳의 예약
  assert.equal(n.pledgesOpen, 51);
  assert.deepEqual(n.closed, [{ label: '식당 F', reason: '예약 3건 부족' }, { label: '소품점 G', reason: '예약 4건 부족' }, { label: '카페 H', reason: '이웃 1곳 부족' }]);
  // 다녀간 손님의 기본값은 제안과 같은 방문율 30%: 예약 10건이면 3명
  assert.deepEqual(n.mine, { open: true, label: '카페 A', count: 10, payments: 3, rate: 30, sales: 42672, afterCost: 23004, wage: 16050, profit: 6954 });
  // 시범의 목표인 절반(5명)이면
  assert.deepEqual(L.night(L.setPayments(s, 5)).mine, { open: true, label: '카페 A', count: 10, payments: 5, rate: 50, sales: 71120, afterCost: 38340, wage: 16050, profit: 22290 });
  s = L.setPayments(s, 2);
  assert.deepEqual(L.night(s).mine, { open: true, label: '카페 A', count: 10, payments: 2, rate: 20, sales: 28448, afterCost: 15336, wage: 16050, profit: -714 });
  assert.deepEqual(L.night(L.setPayments(s, 0)).mine, { open: true, label: '카페 A', count: 10, payments: 0, rate: 0, sales: 0, afterCost: 0, wage: 16050, profit: -16050 });
  assert.equal(L.setPayments(s, 11), s);
  assert.equal(L.setPayments(s, -1), s);
  assert.equal(L.setPayments(s, 1.5), s);
  assert.equal(L.setPayments(s, 2), s);
  assert.equal(L.setPayments(s, null).payments, null);
  assert.equal(L.setPhase(L.setPhase(s, 'result'), 'report').payments, 2);
  assert.equal(L.setPhase(s, 'pledge').payments, null);
  // 예약 12건 x 30% = 3.6명은 반올림해 4명, 방문율은 정수 %
  const odd = L.setPhase(L.pledge(L.addCrowd(pledgeStage(), 'A', 2), 'me', 'A'), 'report');
  assert.deepEqual([L.night(odd).mine.count, L.night(odd).mine.payments, L.night(odd).mine.rate], [12, 4, 33]);
  // 5인 이상 가게에서 직원이 남으면 인건비가 커져 예약 17건을 걸고, 그 30%는 5명
  let big = L.setMy(L.setPhase(L.create(), 'condition'), { big: true, stayer: 'staff' });
  big = L.setPhase(L.pledge(L.setRole(big, 'guest'), 'me', 'A'), 'report');
  assert.deepEqual(L.night(big).mine, { open: true, label: '카페 A', count: 17, payments: 5, rate: 29, sales: 71120, afterCost: 38340, wage: 32100, profit: 6240 });
  // 꺼진 밤: 늦게 열지 않았으니 결제와 인건비는 0
  const dark = L.setPhase(pledgeStage(), 'report');
  n = L.night(dark);
  assert.deepEqual([n.openCount, n.open, n.closed.length], [0, [], 8]);
  assert.deepEqual(n.mine, { open: false, label: '카페 A', count: 9, payments: 0, rate: 0, sales: 0, afterCost: 0, wage: 0, profit: 0 });
  // 소품점 값이 없으면 다음 단계로 가지 않고 돈 칸은 null
  let g = L.setMy(L.setPhase(L.create(), 'condition'), { trade: 'goods' });
  g = L.setPhase(L.pledge(L.setRole(g, 'guest'), 'me', 'A'), 'report');
  const gm = L.night(g).mine;
  assert.equal(g.phase, 'condition');
  assert.equal(gm.open, false);
  for (const k of ['payments', 'rate', 'sales', 'afterCost', 'wage', 'profit']) assert.equal(gm[k], null, k);
  // 식당 2명: 예약 4건 x 30% = 1.2명이면 1명
  let f = L.setMy(L.setPhase(L.create(), 'condition'), { trade: 'food' });
  f = L.setPhase(L.pledge(L.setRole(f, 'guest'), 'me', 'A'), 'report');
  assert.deepEqual(L.night(f).mine, { open: true, label: '식당 A', count: 4, payments: 1, rate: 25, sales: 62976, afterCost: 33950, wage: 32100, profit: 1850 });
  // 소개에서 바로 온 보고서에도 숫자는 나온다(화면은 result가 없으면 가상 부분을 그리지 않는다)
  assert.equal(L.night(L.setPhase(L.create(), 'report')).openCount, 0);
});

test('제안값대로 연 가게는 기본 방문 수로 인건비를 넘는다 (모든 업종, 직원 수, 남는 사람, 인원)', () => {
  const rows = [];
  for (const trade of ['cafe', 'dessert', 'food']) rows.push({ trade });
  // 소품점은 한도 안과 밖을 모두 검사한다.
  for (let ticket = 1000; ticket <= 200000; ticket += ticket < 20000 ? 1000 : 10000) {
    for (let cost = 0; cost <= 95; cost += 5) rows.push({ trade: 'goods', ticket, costRate: cost / 100 });
  }
  let checked = 0, capped = 0;
  for (const row of rows) {
    for (const big of [false, true]) {
      for (const stayer of ['owner', 'staff']) {
        for (const people of [1, 2]) {
          const my = Object.assign({ big, stayer, people }, row);
          const sug = S.calc(my);
          assert.ok(sug.ready, JSON.stringify(my));
          let s = L.setMy(L.setPhase(L.create(), 'condition'), my);
          if (Math.ceil((sug.needMax * 10) / Math.round(sug.visitRate * 10)) > S.MAX_PLEDGES) {
            capped += 1;
            assert.equal(sug.pledges, null);
            assert.ok(sug.shortfall > 0);
            assert.equal(L.shopOf(s, 'A').crowd, 0);
            assert.equal(L.setPhase(s, 'pledge'), s);
            continue;
          }
          assert.equal(L.shopOf(s, 'A').m, sug.pledges);
          s = L.setPhase(L.pledge(L.setRole(s, 'guest'), 'me', 'A'), 'report');
          // 예약이 제안값보다 더 모여도 마찬가지다
          for (const extra of [0, 1, 2, 3, 7]) {
            const t = extra ? L.setPhase(L.addCrowd(L.setPhase(s, 'pledge'), 'A', extra), 'report') : s;
            const mine = L.night(t).mine;
            const tag = JSON.stringify(my) + ' +' + extra;
            assert.equal(mine.open, true, tag);
            assert.equal(mine.count, sug.pledges + extra, tag);
            assert.equal(mine.payments, Math.round(mine.count * sug.visitRate), tag);
            assert.ok(mine.payments >= sug.needMax, tag);
            assert.ok(mine.afterCost >= mine.wage && mine.profit >= 0, tag + ' ' + mine.profit);
            assert.equal(mine.rate, Math.round((mine.payments * 100) / mine.count), tag);
          }
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 1000, 'checked ' + checked);
  assert.ok(capped > 0, 'capped ' + capped);
});

test('pack과 unpack: 왕복하면 같은 골목, 손님 id는 나가지 않는다', () => {
  const states = [];
  let s = L.setMy(L.setPhase(L.create(), 'condition'), { trade: 'goods', ticket: 30000, costRate: 0.45, big: true, stayer: 'staff', people: 2 });
  s = L.setCondition(s, { k: 5 });
  states.push(L.create(), s);
  s = L.setRole(s, 'guest');
  s = L.pledge(L.pledge(L.pledge(s, 'secret-visitor-1', 'A'), 'secret-2', 'A'), 'secret-3', 'F');
  s = L.addCrowd(s, 'G', 2);
  states.push(s, L.setPhase(s, 'result'), L.setPayments(L.setPhase(s, 'report'), 3), L.setPhase(L.create(), 'report'));
  for (const st of states) {
    const p = L.pack(st);
    const text = JSON.stringify(p);
    assert.ok(!/secret/.test(text));
    assert.ok(text.length < 1000, text.length);
    const u = L.unpack(JSON.parse(text));
    assert.ok(u);
    assert.equal(u.phase, st.phase);
    assert.deepEqual(u.my, st.my);
    assert.deepEqual(L.counts(u), L.counts(st));
    assert.deepEqual(L.judge(u), L.judge(st));
    assert.deepEqual(u.result, st.result);
    assert.equal(u.payments, st.payments);
    assert.deepEqual(L.night(u), L.night(st));
    // 되살린 예약은 이름이 없으므로 표(mark)만 다르다
    assert.deepEqual(Object.assign({}, L.pack(u), { mark: p.mark }), p);
    assert.equal(Object.keys(p.mark).length, Object.keys(st.pledges).length);
    assert.deepEqual(u.shops.map((x) => [x.id, x.x, x.side, x.mine]), st.shops.map((x) => [x.id, x.x, x.side, x.mine]));
  }
});

test('unpack은 모양이 틀린 것을 null로 돌려준다', () => {
  const good = L.pack(L.pledge(pledgeStage(), 'me', 'A'));
  assert.ok(L.unpack(good));
  const bad = (edit) => {
    const o = JSON.parse(JSON.stringify(good));
    edit(o);
    return L.unpack(o);
  };
  const edits = [
    (o) => { o.v = 2; }, (o) => { delete o.v; }, (o) => { o.phase = 'night'; },
    (o) => { o.shops[1].id = 'Z'; }, (o) => { o.shops.pop(); }, (o) => { o.shops.push(o.shops[0]); },
    (o) => { o.shops.reverse(); }, (o) => { o.shops[2].k = 3; }, (o) => { o.shops[2].k = 8; },
    (o) => { o.shops[2].m = 0; }, (o) => { o.shops[2].m = 21; }, (o) => { o.shops[2].crowd = 31; },
    (o) => { o.shops[2].crowd = -1; }, (o) => { o.shops[2].real = 1.5; }, (o) => { o.shops[2].real = -2; },
    (o) => { o.shops[2].m = '8'; }, (o) => { o.shops[2].k = null; }, (o) => { o.shops[3].trade = 'bar'; },
    (o) => { o.shops[3].trade = 'food'; }, (o) => { o.shops[0].trade = 'food'; }, (o) => { o.my.trade = 'food'; },
    (o) => { o.my.people = 3; }, (o) => { o.my.stayer = 'boss'; }, (o) => { o.my.big = 1; },
    (o) => { o.my.ticket = 5; }, (o) => { o.my.costRate = 1; }, (o) => { delete o.my; }, (o) => { o.shops = {}; },
    (o) => { o.payments = 100; }, (o) => { o.payments = -1; }, (o) => { o.shops[4] = null; },
    (o) => { o.judged = 'no'; }, (o) => { o.judged = 0; }, (o) => { o.judged = null; },
    (o) => { o.phase = 'result'; o.judged = false; }
  ];
  edits.forEach((e, i) => assert.equal(bad(e), null, 'edit ' + i));
  for (const x of [undefined, null, 0, 'x', [], {}, NaN]) assert.equal(L.unpack(x), null);
});

test('휴대폰은 판정한 저녁만 결과로 본다: 판정 전과 판정 없는 보고서에서는 예약 화면에서 기다린다', () => {
  const pledged = L.pledge(pledgeStage(), 'me', 'A');
  const phone = (host) => L.forGuest(L.unpack(JSON.parse(JSON.stringify(L.pack(host)))));
  // 가게 화면이 처음 화면에서 바로 실제 밤 보고서로 갔다
  const realOnly = L.setPhase(L.create(), 'report');
  assert.equal(L.pack(realOnly).judged, false);
  assert.equal(L.unpack(L.pack(realOnly)).result, null);
  for (const host of [L.create(), L.setPhase(L.create(), 'condition'), realOnly, L.setPhase(L.setPhase(pledged, 'intro'), 'report')]) {
    const p = phone(host);
    assert.equal(p.phase, 'pledge', host.phase);
    assert.equal(p.result, null);
    assert.equal(p.role, 'guest');
    assert.deepEqual(L.counts(p), L.counts(host));
  }
  // 판정 전 예약 단계는 그대로, 판정한 결과와 보고서는 판정과 함께 온다
  assert.equal(phone(pledged).phase, 'pledge');
  for (const host of [L.setPhase(pledged, 'result'), L.setPhase(pledged, 'report'), L.setPhase(L.setPhase(pledged, 'result'), 'report')]) {
    const p = phone(host);
    assert.equal(p.phase, host.phase);
    assert.ok(p.result);
    assert.deepEqual(p.result, host.result);
  }
  // judged가 없는 옛 모양은 판정한 것으로 본다
  const old = L.pack(L.setPhase(pledged, 'report'));
  delete old.judged;
  assert.deepEqual(L.unpack(old).result, L.setPhase(pledged, 'report').result);
  // 엉뚱한 상태는 그대로 돌려준다
  for (const bad of [undefined, null, {}, { shops: [] }]) assert.equal(L.forGuest(bad), bad);
  const frozen = deepFreeze(L.setPhase(L.create(), 'report'));
  L.forGuest(frozen);
});

test('restore: 저장한 상태 전체를 되살리고 틀린 것은 null', () => {
  let s = L.setMy(L.setPhase(L.create(), 'condition'), { trade: 'food', big: true, stayer: 'staff' });
  s = L.setRole(s, 'guest');
  s = L.pledge(L.pledge(s, 'me', 'A'), 'other', 'F');
  const realOnly = L.setPhase(L.create(), 'report');
  for (const st of [L.create(), s, L.setPhase(s, 'result'), L.setPayments(L.setPhase(s, 'report'), 1), realOnly]) {
    const back = L.restore(JSON.parse(JSON.stringify(st)));
    assert.deepEqual(back, st);
  }
  // 판정 없이 들어간 보고서는 판정 없이 되살리고, 판정한 보고서는 다시 판정한다
  assert.equal(L.restore(JSON.parse(JSON.stringify(realOnly))).result, null);
  const judgedRaw = JSON.parse(JSON.stringify(L.setPhase(s, 'report')));
  judgedRaw.result = { lit: true, open: ['Z'], rounds: [], off: {} };
  assert.deepEqual(L.restore(judgedRaw).result, L.judge(L.setPhase(s, 'report')));
  const resultRaw = JSON.parse(JSON.stringify(L.setPhase(s, 'result')));
  resultRaw.result = null;
  assert.deepEqual(L.restore(resultRaw).result, L.judge(s));
  const unpacked = L.unpack(L.pack(s));
  assert.deepEqual(L.restore(JSON.parse(JSON.stringify(unpacked))), unpacked);
  const good = JSON.parse(JSON.stringify(s));
  const bad = (edit) => {
    const o = JSON.parse(JSON.stringify(good));
    edit(o);
    return L.restore(o);
  };
  const edits = [
    (o) => { o.v = 0; }, (o) => { o.role = 'boss'; },
    (o) => { o.pledges.me = 'Z'; }, (o) => { o.pledges['bad id'] = 'A'; }, (o) => { o.pledges = []; },
    (o) => { o.shops[0].m = 25; }, (o) => { o.shops[1].x = 999; o.shops[1].id = 'Q'; }, (o) => { o.my.ticket = 1; },
    (o) => { o.payments = 99; }
  ];
  edits.forEach((e, i) => assert.equal(bad(e), null, 'edit ' + i));
  const evil = JSON.parse('{"__proto__":{"polluted":1}}');
  assert.equal(L.restore(Object.assign({}, good, { pledges: evil })), null);
  assert.equal(L.unpack(Object.assign(JSON.parse(JSON.stringify(L.pack(s))), { my: Object.assign(JSON.parse('{"__proto__":{"x":1}}'), good.my) })).my.x, undefined);
  for (const x of [undefined, null, 0, 'x', [], {}]) assert.equal(L.restore(x), null);
});

test('adopt: 받은 이름 없는 예약 하나를 내 예약으로', () => {
  const host = L.pledge(L.pledge(pledgeStage(), 'me', 'A'), 'other', 'B');
  const u = L.unpack(L.pack(host));
  const mine = L.adopt(u, 'me', 'A');
  assert.deepEqual(L.counts(mine), L.counts(host));
  assert.equal(L.recommend(mine, 'me').find((r) => r.id === 'A').mine, true);
  assert.equal(L.adopt(mine, 'me', 'A'), mine);
  assert.equal(L.adopt(u, 'me', 'C'), u);
});

test('어떤 함수도 받은 상태를 바꾸지 않는다', () => {
  const states = [L.create(), L.setPhase(L.create(), 'condition'), L.pledge(pledgeStage(), 'me', 'A'),
    L.setPhase(L.pledge(pledgeStage(), 'me', 'A'), 'result'), L.setPhase(pledgeStage(), 'report'), L.setPhase(L.create(), 'report')];
  for (const raw of states) {
    const s = deepFreeze(raw);
    const copy = JSON.stringify(s);
    L.setPhase(s, 'result'); L.setPhase(s, 'pledge'); L.setRole(s, 'guest'); L.setRole(s, 'shop');
    L.setMy(s, { trade: 'food', big: true }); L.setMy(s, { trade: 'goods', ticket: 9000, costRate: 0.3 });
    L.setCondition(s, { k: 4, m: 3 }); L.useSuggestion(s);
    L.pledge(s, 'me', 'B'); L.pledge(s, 'x', 'C'); L.cancel(s, 'me'); L.addCrowd(s, 'F', 2);
    L.count(s, 'A'); L.counts(s); L.crowdAt(s, 0.4); L.judge(s); L.closest(s); L.helps(s, 'B', 'me'); L.effect(s, 'me'); L.elsewhere(s, 'me');
    L.recommend(s, 'me'); L.notice(s, 'shop'); L.notice(s, 'guest', 'me'); L.night(s); L.setPayments(s, 1);
    L.unpack(L.pack(s)); L.adopt(s, 'y', 'A');
    assert.equal(JSON.stringify(s), copy);
  }
});

test('엉뚱한 입력에는 받은 상태를 그대로 돌려주고 멈추지 않는다', () => {
  const s = deepFreeze(L.pledge(pledgeStage(), 'me', 'A'));
  const junk = [undefined, null, NaN, '', 'Z', '__proto__', 'constructor', 'toString', 0, -1, 1e9, Infinity, {}, [], () => 1, true];
  const stateFns = ['setPhase', 'setRole', 'setMy', 'setCondition', 'cancel', 'setPayments'];
  for (const x of junk) {
    for (const f of stateFns) {
      const out = L[f](s, x);
      const fine = (f === 'setMy' && x !== null && typeof x === 'object') || (f === 'setPayments' && (x === 0 || x === null));
      if (!fine) assert.equal(out, s, f + ' ' + String(x));
    }
    for (const y of junk) {
      if (y !== null) assert.equal(L.pledge(s, x, y), s, 'pledge ' + String(x) + ' ' + String(y));
      assert.equal(L.addCrowd(s, x, y), s);
      assert.equal(L.helps(s, x, y), 0);
    }
    assert.equal(L.count(s, x), 0);
    assert.equal(L.shopOf(s, x), null);
    assert.equal(L.label(x), '');
    assert.equal(L.shortReason(x), '');
    assert.equal(L.longReason(x), '');
    L.recommend(s, x); L.notice(s, x, x); L.crowdAt(s, x);
  }
  // 상태 자리에 엉뚱한 값이 와도 멈추지 않는다
  for (const bad of [undefined, null, 0, 'state', [], {}, { shops: [] }, { shops: [null], pledges: {}, my: {} }]) {
    for (const f of ['setPhase', 'setRole', 'setMy', 'setCondition', 'useSuggestion', 'pledge', 'cancel', 'addCrowd', 'setPayments', 'adopt']) {
      assert.equal(L[f](bad, 'A', 'A'), bad, f);
    }
    assert.deepEqual(L.judge(bad), { lit: false, open: [], rounds: [], off: {} });
    assert.equal(L.closest(bad), null);
    assert.equal(L.helps(bad, 'A', 'me'), 0);
    assert.deepEqual(L.counts(bad), {});
    assert.deepEqual(L.crowdAt(bad, 0.5), {});
    assert.equal(L.count(bad, 'A'), 0);
    assert.deepEqual(L.recommend(bad, 'me'), []);
    assert.equal(L.effect(bad, 'me'), null);
    assert.equal(L.elsewhere(bad, 'me'), null);
    assert.deepEqual(L.notice(bad, 'shop'), { title: '', body: '' });
    assert.equal(L.night(bad), null);
    assert.equal(L.pack(bad), null);
  }
  // 손님 id는 짧은 글자만
  assert.equal(L.pledge(pledgeStage(), 'a'.repeat(65), 'A').pledges['a'.repeat(65)], undefined);
  assert.equal(L.pledge(pledgeStage(), 'has space', 'A').pledges['has space'], undefined);
  assert.equal(Object.keys(L.pledge(pledgeStage(), 'constructor', 'A').pledges).length, 1);
});

test('판정 미리보기는 빠르다: recommend 1,000번이 1초 안에', () => {
  const s = L.pledge(pledgeStage(), 'me', 'A');
  const t0 = Date.now();
  for (let i = 0; i < 1000; i += 1) L.recommend(s, 'me');
  assert.ok(Date.now() - t0 < 1000, String(Date.now() - t0));
});

// ---------- 3차: 이웃이 모자란 가게(neighborsShort)와 목록의 short ----------
test('neighborsShort: 기본 저녁은 H만 이웃 2곳, A에 예약 하나면 H만 1곳, 그 뒤로 B C D E는 없다', () => {
  const s = pledgeStage();
  assert.deepEqual(L.neighborsShort(s), { H: 2 });
  const one = L.pledge(s, 'me', 'A');
  assert.deepEqual(L.neighborsShort(one), { H: 1 });
  const more = L.addCrowd(one, 'F', 3);
  assert.deepEqual(L.neighborsShort(more), {});
  ['B', 'C', 'D', 'E'].forEach((id) => assert.equal(L.neighborsShort(one)[id], undefined));
});

test('neighborsShort: 예약이 안 찬 가게는 넣지 않고, 모두 모자라면 모두 넣는다', () => {
  let s = pledgeStage();
  // 예약이 찬 가게가 둘뿐: 둘 다 k - 1만큼 모자란다
  const two = { A: 10, B: 10, C: 0, D: 0, E: 0, F: 0, G: 0, H: 0 };
  assert.deepEqual(L.neighborsShort(s, two), { A: 3, B: 3 });
  // 모두 찼으면 F = 8, 이웃은 7곳이라 k 7까지 모자라지 않는다
  const all = { A: 20, B: 20, C: 20, D: 20, E: 20, F: 20, G: 20, H: 20 };
  assert.deepEqual(L.neighborsShort(s, all), {});
  // 아무도 안 찼으면 빈 묶음
  assert.deepEqual(L.neighborsShort(s, { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, G: 0, H: 0 }), {});
  // 수를 주지 않으면 지금 상태와 같다
  assert.deepEqual(L.neighborsShort(s, undefined), L.neighborsShort(s, L.counts(s)));
});

test('neighborsShort와 recommend의 short는 엉뚱한 입력에 멈추지 않는다', () => {
  for (const bad of [undefined, null, 0, 'x', [], {}, NaN, { shops: 3 }]) assert.deepEqual(L.neighborsShort(bad), {});
  const s = pledgeStage();
  // 모양이 틀린 수는 지금 상태의 수로 본다
  for (const c of [null, 'x', [], { A: -1 }, { A: 1.5 }, { A: NaN }, { A: 'x' }]) {
    assert.deepEqual(L.neighborsShort(s, c), { H: 2 });
  }
  deepFreeze(s);
  L.neighborsShort(s, { A: 10 });
  L.recommend(s, 'me', { A: 1 });
});

test('recommend: 줄마다 short, 수를 주면 count/missing/short는 그 수를 따르고 helps는 0', () => {
  const s = pledgeStage();
  const rows = (r) => Object.fromEntries(r.map((x) => [x.id, x]));
  const now = rows(L.recommend(s, 'me'));
  assert.equal(now.H.short, 2);
  assert.equal(now.A.short, 0);
  assert.equal(now.A.missing, 1);
  assert.equal(now.A.helps, 5);
  const c = L.crowdAt(s, 0.3);
  const early = rows(L.recommend(s, 'me', c));
  Object.keys(c).forEach((id) => {
    assert.equal(early[id].count, c[id]);
    assert.equal(early[id].missing, Math.max(0, early[id].m - c[id]));
    assert.equal(early[id].helps, 0);
    assert.equal(early[id].short, L.neighborsShort(s, c)[id] || 0);
  });
});

test('pack: 예약마다 짧은 표(mark)와 저녁 번호(ev), 휴대폰은 자기 표로 제 예약을 안다', () => {
  let s = L.pledge(L.pledge(pledgeStage(), 'phone-one', 'A'), 'phone-two', 'D');
  const p = L.pack(s, 1234);
  assert.equal(p.ev, 1234);
  assert.equal(p.mark[L.tag('phone-one')], 'A');
  assert.equal(p.mark[L.tag('phone-two')], 'D');
  assert.equal(p.mark[L.tag('phone-three')], undefined);
  assert.ok(!/phone/.test(JSON.stringify(p)));
  assert.ok(L.unpack(JSON.parse(JSON.stringify(p))));
  assert.equal(L.pack(s).ev, undefined);
  assert.equal(L.tag('x y'), '');
  // 틀린 표나 저녁 번호는 받지 않는다
  const bad = (edit) => { const o = JSON.parse(JSON.stringify(p)); edit(o); return L.unpack(o); };
  assert.equal(bad((o) => { o.ev = -1; }), null);
  assert.equal(bad((o) => { o.ev = 'x'; }), null);
  assert.equal(bad((o) => { o.mark = []; }), null);
  assert.equal(bad((o) => { o.mark[L.tag('phone-one')] = 'Z'; }), null);
  assert.equal(bad((o) => { o.mark.zzzzzzzz = 'A'; }), null);
  // 가게의 예약 수보다 많은 표는 틀린 것이다
  assert.equal(bad((o) => { o.mark.abc = 'D'; }), null);
});

// ---------- 뒤로, 앞으로 가기 ----------
test('뒤로 가기: 같은 저녁이면 그 단계로 가고, 지난 저녁의 기록은 판정하지 않는다', () => {
  const pledged = L.pledge(L.setRole(L.setPhase(L.create(), 'pledge'), 'guest'), 'me', 'A');
  // 같은 저녁: 판정으로 다시 가면 같은 결과가 나온다
  const again = L.revisit(pledged, { phase: 'result', role: 'guest', real: false }, true);
  assert.equal(again.phase, 'result');
  assert.equal(again.result.open.length, 5);
  // '처음부터' 뒤: 지난 저녁의 판정 자리에는 예약 화면이 나온다
  const fresh = L.create();
  const back = L.revisit(fresh, { phase: 'result', role: 'guest', real: false }, false);
  assert.equal(back.phase, 'pledge');
  assert.equal(back.role, 'guest');
  assert.equal(back.result, null);
  // 지난 저녁의 보고서 자리에는 실제 기록만 나온다. 어느 단계에서 가도 같다
  for (const phase of ['intro', 'condition', 'pledge', 'result']) {
    const r = L.revisit(L.setPhase(fresh, phase), { phase: 'report', role: 'guest', real: false }, false);
    assert.equal(r.phase, 'report', phase);
    assert.equal(r.result, null, phase);
  }
  // 실제 기록만 보던 보고서는 같은 저녁이어도 판정하지 않는다
  assert.equal(L.revisit(pledged, { phase: 'report', role: 'shop', real: true }, true).result, null);
  // 16시 조건은 가게의 화면이고, 처음 화면은 판정을 남기지 않는다
  const cond = L.revisit(pledged, { phase: 'condition', role: 'shop', real: false }, true);
  assert.equal(cond.phase, 'condition');
  assert.equal(cond.role, 'shop');
  assert.equal(L.revisit(again, { phase: 'intro', role: 'shop', real: false }, true).result, null);
  // 알 수 없는 기록은 아무것도 바꾸지 않는다
  assert.equal(L.revisit(fresh, null, true), fresh);
  assert.equal(L.revisit(fresh, { phase: 'nowhere' }, true), fresh);
});
