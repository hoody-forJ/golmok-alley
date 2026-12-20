// 보고서 끝의 세 가지 선택: 글이 그 밤의 결과에서 나오고, 고른 대로 다음 밤이 만들어지는지 본다
const test = require('node:test');
const assert = require('node:assert/strict');
for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'visit', 'decide']) require('../js/' + f + '.js');
const A = globalThis.Alley;
const L = A.alley;
const D = A.decide;
const night = (change, pledge) => {
  let s = L.setPhase(L.setPhase(L.create(A.place.make(50, 0, 250)), 'condition'), 'pledge');
  if (change) s = change(s);
  if (pledge) s = L.pledge(s, 'v1', 'A');
  return L.setPhase(s, 'report');
};
const mine = (s) => s.shops.find((x) => x.mine);
const text = (s, id) => D.choices(s).find((c) => c.id === id).text;

test('연 밤: 남은 돈이 글에 나오고, 낮추기는 예약 한 명이다', () => {
  const s = night(null, true);
  assert.deepEqual(D.choices(s).map((c) => c.id), ['same', 'change', 'rest']);
  assert.match(text(s, 'same'), /6,954원이 남았어요/);
  assert.match(text(L.setPayments(s, 2), 'same'), /714원이 모자랐어요/);
  assert.match(text(s, 'change'), /10명에서 9명/);
});

test('예약이 모자라 못 연 밤: 모인 만큼으로 낮춘다', () => {
  const s = night(null, false);
  assert.equal(s.result.off.A.reason, 'pledges');
  assert.match(text(s, 'same'), /0원/);
  assert.match(text(s, 'change'), /10명에서 9명/);
  const next = D.next(s, 'change');
  assert.equal(next.phase, 'condition');
  assert.equal(mine(next).m, 9);
  // 낮춘 조건을 그대로 걸면 이번에는 열린다
  assert.ok(L.judge(L.setPhase(next, 'pledge')).open.includes('A'));
});

test('같은 조건으로 한 번 더: 범위, 조건, 금액은 그대로이고 예약은 비어 있다', () => {
  let s = L.setPhase(L.create(A.place.make(50, 0, 250)), 'condition');
  s = L.setMy(s, { trade: 'dessert' });
  s = L.setMy(s, { own: true });
  s = L.setMy(s, { ticket: 20000, costRate: 0.3 });
  s = L.setCondition(s, { m: 7, k: 5 });
  s = L.setPhase(L.pledge(L.setPhase(s, 'pledge'), 'v1', 'A'), 'report');
  const n = D.next(s, 'same');
  assert.equal(n.phase, 'pledge');
  assert.deepEqual(n.place, s.place);
  assert.deepEqual(n.my, s.my);
  assert.deepEqual([mine(n).m, mine(n).k], [7, 5]);
  assert.deepEqual(n.pledges, {});
  assert.ok(L.restore(JSON.parse(JSON.stringify(n))));
});

test('하루 쉬기는 처음 상태로, 조건이 너무 낮으면 낮추기 대신 올리기가 나온다', () => {
  assert.deepEqual(D.next(night(null, true), 'rest'), L.create());
  const low = night((s) => L.setCondition(s, { m: 1 }), true);
  assert.deepEqual([D.choices(low)[1].title, D.choices(low)[1].off], ['조건 올리기', false]);
  assert.match(A.copy.report.next.more(A.visit.advice(low, 'A')), /^예약이 1명만 모인 밤에는 모자랄 수 있어요/);
  assert.deepEqual(D.choices(L.setPhase(L.create(), 'report')), [], '실제 기록만 볼 때는 없다');
});

test('보고서의 조언과 선택 칸이 언제나 같은 수를 말한다', () => {
  const s = night(null, true);
  const say = (x) => { const t = A.visit.advice(x, 'A'); return [t.kind, A.copy.report.next[t.kind](t)]; };
  const title = (x) => D.choices(x)[1].title;
  assert.deepEqual(say(s), ['keep', '3명이 오면 인건비를 넘어요. 다음에도 예약 10명이면 돼요.']);
  const six = L.setPayments(s, 6);
  assert.deepEqual(say(six), ['less', '3명만 와도 인건비를 넘는데 6명이 왔어요. 다음에는 예약을 5명으로 낮춰도 돼요.']);
  assert.deepEqual([title(six), mine(D.next(six, 'change')).m], ['조건 낮추기', 5]);
  const two = L.setPayments(s, 2);
  assert.equal(say(two)[0], 'more');
  assert.match(text(two, 'change'), /10명에서 15명으로 올려요/);
  assert.deepEqual([title(two), mine(D.next(two, 'change')).m], ['조건 올리기', 15]);
  const one = L.setPayments(s, 1);
  assert.equal(say(one)[0], 'over');
  assert.deepEqual([title(one), D.choices(one)[1].off], ['조건 올리기', true]);
  const none = L.setPayments(s, 0);
  assert.equal(say(none)[0], 'none');
  assert.equal(D.choices(none)[1].off, true);
  // 온 사람 수와 예약 수를 모두 바꿔 봐도 글의 수와 다음 밤의 수가 같다
  for (let m = 1; m <= 20; m += 1) {
    for (let extra = 0; extra <= 20; extra += 5) {
      const base = night((x) => Array.from({ length: extra }, (_, i) => 'p' + i).reduce((y, v) => L.pledge(y, v, 'A'), L.setCondition(x, { m })), true);
      if (!base.result.open.includes('A')) continue;
      for (let n = 0; n <= L.count(base, 'A'); n += 1) {
        const x = L.setPayments(base, n);
        const t = A.visit.advice(x, 'A');
        const to = D.changed(x);
        if (t.kind === 'over' || t.kind === 'none') assert.equal(to, null);
        else if (t.kind !== 'keep') assert.equal(to.m, t.n);
      }
    }
  }
});

test('조언대로 바꾼 다음 날, 16시 화면도 같은 수를 추천한다', () => {
  const here = L.setPhase(L.setVisit(L.setVisit(L.setPhase(night(null, true), 'result'), 'v1', 'left'), 'v1', 'here'), 'report');
  assert.match(text(here, 'change'), /10명에서 8명/);
  const n = D.next(here, 'change');
  assert.deepEqual(n.last, { promised: 10, came: 4 });
  assert.deepEqual([mine(n).m, L.advised(n)], [8, 8]);
  assert.equal(A.copy.condition.lastNight(n.last, L.advised(n)), '지난번에 예약한 10명 중 4명이 왔어요. 그 비율이면 8명이에요.');
  const moved = L.useSuggestion(L.setCondition(n, { m: 12 }));
  assert.equal(mine(moved).m, 8, '추천대로를 눌러도 8명이다');
  assert.deepEqual(L.restore(JSON.parse(JSON.stringify(n))), n, '새로 고쳐도 남는다');
  assert.equal(L.restore(Object.assign(JSON.parse(JSON.stringify(n)), { last: { promised: 1, came: 5 } })).last, null);
  assert.equal(L.setMy(n, { trade: 'dessert' }).last, null, '업종을 바꾸면 처음 추천으로 돌아간다');
  assert.equal(D.next(here, 'same').last, null);
  for (let c = 1; c <= 10; c += 1) {
    const x = L.setPayments(night(null, true), c);
    if (!D.changed(x)) continue;
    const y = D.next(x, 'change');
    if (A.visit.advice(x, 'A').kind !== 'keep') assert.equal(mine(y).m, L.advised(y), c + '명');
    else assert.equal(y.last, null, '어림한 손님 수를 온 사람처럼 말하지 않는다');
  }
});

test('가게가 모자란 범위와 이웃이 모자란 밤에는 내 예약을 낮추라고 하지 않는다', () => {
  const at = (r) => L.setPhase(L.create(A.place.make(0, 0, r)), 'pledge');
  const small = L.setPhase(L.pledge(at(70), 'v1', 'A'), 'report');
  assert.ok(small.shops.length < 5);
  assert.deepEqual([D.choices(small)[1].off, D.choices(small)[1].text], [true, '범위 안 가게가 ' + small.shops.length + '곳뿐이라 조건을 바꿔도 함께 열 수 없어요.']);
  let seen = 0;
  for (let r = 50; r <= 350; r += 10) {
    for (const id of at(r).shops.map((x) => x.id)) {
      const s = L.setPhase(L.pledge(at(r), 'v1', id), 'report');
      const off = s.result.off.A;
      if (!off || off.reason !== 'shops') continue;
      seen += 1;
      const c = D.changed(s);
      assert.ok(c === null || c.m === undefined, r + id);
      if (!c) assert.doesNotMatch(text(s, 'change'), /예약을 \d+명에서/);
    }
  }
  assert.ok(seen > 0);
});

test('카페 L 뒤에는 은, 이를 쓴다', () => {
  const c = A.copy;
  assert.equal(c.notice.guestClosed.title('카페 L'), '카페 L은 오늘 늦게 열지 않아요');
  assert.equal(c.notice.guestOpen.title('카페 L'), '카페 L이 23시 30분까지 열어요');
  assert.equal(c.guest.rule('카페 A', 10, 4), '카페 A는 예약 10명과 이웃 가게 4곳이 모이면 23시 30분까지 열어요.');
});
