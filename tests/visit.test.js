// 결과 뒤의 길(나섰어요, 왔어요), 다음 예약 수, 상인회·자치구용 보기, 발표 키
const test = require('node:test');
const assert = require('node:assert/strict');
for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'visit', 'decide', 'nights', 'buyer', 'range', 'effect', 'present']) require('../js/' + f + '.js');
const A = globalThis.Alley;
const L = A.alley;
const night = (shop, change) => {
  let s = L.setRole(L.create(), 'guest');
  if (change) s = change(s);
  if (shop) s = L.pledge(s, 'v1', shop);
  return L.setPhase(s, 'result');
};

test('누르기 전: 10명 중 3명이 온다고 보고, 다음 수는 제안값과 같다', () => {
  const s = night('A');
  assert.deepEqual(A.visit.row(s, 'A'), { open: true, promised: 10, left: 3, came: 3 });
  assert.equal(A.visit.next(s, 'A'), 10);
  assert.equal(L.night(s).mine.profit, 6954);
});

test('나서고 온 다음: 나온 사람이 먼저 늘고, 왔다고 누르면 온 사람과 다음 수가 바뀐다', () => {
  const left = L.setVisit(night('A'), 'v1', 'left');
  assert.deepEqual(A.visit.row(left, 'A'), { open: true, promised: 10, left: 4, came: 3 });
  const here = L.setVisit(left, 'v1', 'here');
  assert.deepEqual(A.visit.row(here, 'A'), { open: true, promised: 10, left: 4, came: 4 });
  assert.equal(A.visit.next(here, 'A'), 8);
  assert.equal(L.night(here).mine.payments, 4);
  assert.deepEqual(A.decide.changed(L.setPhase(here, 'report')), { m: 8 });
  assert.deepEqual(L.setPhase(here, 'report').visit, { id: 'A', step: 'here' });
  assert.equal(L.setPhase(here, 'pledge').visit, null, '예약으로 돌아가면 지운다');
  assert.deepEqual(L.restore(JSON.parse(JSON.stringify(here))), here, '새로 고쳐도 남는다');
});

test('순서를 건너뛰거나, 예약이 없거나, 안 여는 가게이면 나설 수 없다', () => {
  const s = night('A');
  assert.equal(L.setVisit(s, 'v1', 'here'), s);
  assert.equal(L.setVisit(s, 'v2', 'left'), s);
  const shut = night('G', (x) => L.pledge(x, 'v2', 'A'));
  assert.equal(shut.result.open.includes('G'), false);
  assert.equal(L.setVisit(shut, 'v1', 'left'), shut);
  const off = night(null);
  assert.equal(L.setVisit(off, 'v1', 'left'), off);
});

test('손님 수를 바꾸면 다음 수도 같은 식으로 바뀌고, 아무도 안 오면 계산하지 않는다', () => {
  const s = night('A');
  assert.equal(A.visit.next(L.setPayments(s, 10), 'A'), 3);
  assert.equal(A.visit.next(L.setPayments(s, 1), 'A'), 30);
  assert.equal(A.visit.next(L.setPayments(s, 0), 'A'), null);
  assert.equal(A.visit.next(s, 'C'), null, '소품점은 금액을 모른다');
});

test('상인회·자치구용: 이 밤의 수가 가게별 수의 합과 같다', () => {
  const s = night('A');
  const t = A.visit.town(s);
  assert.equal(t.open, 5);
  assert.equal(t.known + t.unknown, 5);
  assert.equal(t.promised, L.night(s).pledgesOpen);
  assert.equal(t.came, s.result.open.reduce((n, id) => n + L.arrived(s, id), 0));
  const off = A.visit.town(night(null));
  assert.deepEqual([off.lit, off.came, off.rate], [false, 0, null]);
  assert.equal(A.buyer.lines(night(null)).length, 3);
});

test('상인회·자치구용: 목표 넷은 제안서의 값이고 가설이라고 적는다', () => {
  const c = A.copy.buyer;
  assert.deepEqual(c.goalList.map((x) => [x.name, c.goal(x.target)]), [['함께 연 밤', '목표(가설) 50% 이상'], ['예약하고 온 사람', '목표(가설) 50% 이상'],
    ['연 가게 중 손해 없는 곳', '목표(가설) 70% 이상'], ['다시 참여한 가게', '목표(가설) 60% 이상']]);
  assert.equal(c.sample, '예시 수');
  assert.match(c.note, /협의 전/);
});

test('상인회·자치구용: 처음 예시는 넷 중 셋이라 고치기, 방문이 50이면 넓히기, 하나 이하이면 멈추기', () => {
  const v = A.buyer.firstValues();
  assert.deepEqual(A.buyer.decide(v), { passed: 3, all: 4, step: 'fix' });
  assert.equal(A.buyer.decide({ ...v, visits: 40 }).step, 'fix');
  assert.deepEqual(A.buyer.decide({ ...v, visits: 50 }), { passed: 4, all: 4, step: 'grow' });
  assert.equal(A.buyer.decide({ nights: 8, visits: 0, noloss: 0, again: 0 }).step, 'stop');
  assert.equal(A.buyer.decide({ nights: 8, visits: 50, noloss: 13, again: 11 }).step, 'fix');
});

test('내 예약 한 건이 한 일: 나를 빼고 같은 규칙을 다시 돌린 수다', () => {
  const s = night('A');
  assert.deepEqual(L.effect(s, 'v1'), { shop: 'A', from: 0, to: 5 });
  assert.equal(A.effect.line(s, 'v1'), '신청 전후, 연장 조건을 채운 가게 0곳 → 5곳');
  assert.equal(L.effect(s, 'v2'), null);
  assert.equal(A.effect.line(s, 'v2'), '');
  assert.equal(A.effect.line(night('D'), 'v1'), '아직 연장 조건을 채운 가게가 없어요.');
  const full = night('D', (x) => L.pledge(x, 'v2', 'A'));
  assert.equal(A.effect.line(full, 'v1'), '신청 전에도 5곳이 연장 조건을 채웠어요.');
  // 어느 범위, 어느 가게에서나 손으로 뺀 결과와 같다
  for (const r of [150, 200, 300, 350]) {
    const base = L.setRole(L.create(A.place.make(0, 0, r)), 'guest');
    for (const x of base.shops) {
      const e = L.effect(L.pledge(base, 'v1', x.id), 'v1');
      assert.deepEqual([e.from, e.to], [L.judge(base).open.length, L.judge(L.pledge(base, 'v1', x.id)).open.length], r + x.id);
    }
  }
});

test('다른 가게에 예약했다면: 예약 수는 같고 내 예약만 옮긴 밤이다. 바뀌는 밤이 없으면 없다', () => {
  const s = night('A');
  const o = L.elsewhere(s, 'v1');
  const sum = (x) => Object.values(L.counts(x)).reduce((a, b) => a + b, 0);
  assert.deepEqual([o.from, o.id, o.state.result.open.length, sum(o.state), sum(s)], ['A', 'D', 0, 71, 71]);
  assert.deepEqual(o.state.result, L.judge(L.pledge(L.setPhase(s, 'pledge'), 'v1', 'D')));
  assert.equal(o.every, 7);
  assert.equal(A.copy.other.title('카페 D', 0), '카페 D에 예약했다면 한 곳도 못 열어요');
  assert.equal(A.effect.why(o.state), '예약 수는 71건으로 똑같아요. 그런데 카페 A에 1명이 모자라서 함께 못 열어요.');
  assert.deepEqual(s.pledges, { v1: 'A' }, '내 밤은 그대로다');
  const back = L.elsewhere(night('D'), 'v1');
  assert.deepEqual([back.id, back.state.result.open.length], ['A', 5]);
  assert.equal(L.elsewhere(s, 'v2'), null);
  assert.equal(L.elsewhere(night('D', (x) => L.pledge(L.pledge(x, 'v2', 'A'), 'v3', 'A')), 'v1'), null);
});

test('범위 직접 넣기: m와 km를 읽고, 한도 밖이나 수가 아닌 글은 받지 않는다', () => {
  const r = (t, u) => A.range.read(t, u, 10, 500);
  assert.deepEqual([r('150', 'm'), r(' 200 ', 'm'), r('143', 'm'), r('0.25', 'km'), r('0,5', 'km')], [150, 200, 140, 250, 500]);
  for (const [t, u] of [['', 'm'], ['9', 'm'], ['501', 'm'], ['0.6', 'km'], ['-50', 'm'], ['abc', 'm'], ['1e2', 'm'], ['150', 'km'], ['0.001', 'km']]) assert.equal(r(t, u), null, t + u);
});

test('자주 쓰는 범위: 150m, 300m, 500m 가운데 한도 안의 것만, 직접 넣기와 같은 값으로', () => {
  assert.deepEqual(A.range.quick(10, 500), [150, 300, 500]);
  assert.deepEqual(A.range.quick(10, 400), [150, 300], '한도 밖의 500m는 빠진다');
  assert.deepEqual(A.range.quick(200, 300), [300]);
  assert.deepEqual(A.range.quick(10, 100), []);
  // 고른 값은 직접 넣었을 때 읽히는 값과 같다 (10m 칸, 한도 안)
  for (const m of A.range.quick(A.place.R_MIN, 500)) assert.equal(A.range.read(String(m), 'm', A.place.R_MIN, 500), m);
  assert.equal(typeof A.copy.place.quick, 'string');
  assert.ok(A.copy.place.quick.length > 0);
});

const BOX = { x0: -400, y0: -400, x1: 400, y1: 400 };
test('더 넓은 범위: 가게가 하나라도 더 들어오고, 더 없으면 null', () => {
  assert.equal(A.place.shops(A.place.wider(A.place.DEFAULT, null)).length, 9);
  assert.equal(A.place.wider(A.place.make(0, 0, 350), BOX), null);
  assert.equal(A.place.wider(A.place.make(0, 0, 150), { x0: -150, y0: -150, x1: 150, y1: 150 }), null);
});

test('발표 키: ?present=1일 때만, 단추와 같은 함수를 차례로 부른다', () => {
  assert.equal(A.present.on('?present=1'), true);
  for (const q of ['', '?present=0', '?present=10', '?xpresent=1']) assert.equal(A.present.on(q), false, q);
  const log = [];
  const act = new Proxy({}, { get: (_, k) => (v) => log.push(k + (v ? ':' + v : '')) });
  const run = (key, judged) => { log.length = 0; A.present.keysOf({ act, judged: () => judged, openQr: () => log.push('qr'), closeQr: () => log.push('noqr') })[key](); return log.join(' '); };
  // 4가 아닌 키는 먼저 큰 QR 부름을 거둔다. 방이 늦게 이어져도 다른 장면 위로 QR 판이 열리지 않는다
  assert.equal(run(1), 'noqr restart');
  assert.equal(run(2), 'noqr restart judge');
  assert.equal(run(3), 'noqr restart pledge:A judge');
  assert.equal(run(4), 'restart together qr');
  assert.equal(run(6), 'noqr restart pledge:A judge other');
  assert.equal(run(5, true), 'noqr report');
  assert.equal(run(5, false), 'noqr restart pledge:A judge report');
  // closeQr를 주지 않아도 키는 그대로 돈다
  log.length = 0;
  A.present.keysOf({ act, judged: () => false, openQr: () => log.push('qr') })[3]();
  assert.equal(log.join(' '), 'restart pledge:A judge');
});

// 화면 없이 도는 가짜 노드. 단추 누르기와 속성만 흉내 낸다
function fakeNode(tag, attrs) {
  const n = { tag, attrs: {}, kids: [], ls: {}, dataset: {}, hidden: false, value: '', text: '' };
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'on') for (const [t, f] of Object.entries(v)) (n.ls[t] = n.ls[t] || []).push(f);
    else if (k === 'text') n.text = v;
    else { n.attrs[k] = v; if (k.startsWith('data-')) n.dataset[k.slice(5)] = v; }
  }
  n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
  n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
  n.removeAttribute = (k) => { delete n.attrs[k]; };
  n.addEventListener = (t, f) => { (n.ls[t] = n.ls[t] || []).push(f); };
  n.fire = (t, e) => (n.ls[t] || []).forEach((f) => f(e || { preventDefault() {} }));
  n.focus = () => {}; n.select = () => {};
  return n;
}
function fakeDom(log) {
  const h = (tag, attrs, ...kids) => { const n = fakeNode(tag, attrs); n.kids = kids.flat().filter(Boolean); return n; };
  return { h, nid: (p) => p + '1', setText: (el, t) => { el.text = t; }, flag() {}, put() {},
    show: (el, on) => { el.hidden = !on; },
    radios: () => ({ el: h('div'), set() {} }),
    raise: () => log.push('raise'), shut: () => log.push('shut') };
}
const walk = (n, out = []) => { out.push(n); (n.kids || []).forEach((k) => typeof k === 'object' && walk(k, out)); return out; };

test('자주 쓰는 범위: 누르면 직접 넣기와 같은 done으로 바꾸고 창을 닫는다. 지금 범위만 눌림 표시', () => {
  const keep = A.dom;
  const log = [];
  A.dom = fakeDom(log);
  try {
    const done = [];
    const s = A.range.sheet((m, by) => { done.push([m, by]); log.push('done'); });
    const chips = walk(s.el).filter((n) => n.dataset.m);
    assert.deepEqual(chips.map((b) => Number(b.dataset.m)), [150, 300, 500]);
    s.open(300, 50, 400);
    const at = (m) => chips.find((b) => Number(b.dataset.m) === m);
    assert.equal(at(300).attrs['aria-pressed'], 'true');
    assert.equal(at(150).attrs['aria-pressed'], 'false');
    assert.equal(at(500).hidden, true, '한도 400m를 넘는 500m는 숨긴다');
    assert.equal(at(150).hidden, false);
    s.open(300, 50, 500);
    assert.equal(at(500).hidden, false);
    assert.deepEqual(chips.filter((b) => b.attrs['aria-pressed'] === 'true').map((b) => b.dataset.m), ['300']);
    log.length = 0;
    at(500).fire('click');
    assert.deepEqual(done, [[500, 50]], 'open에서 받은 한 번에 바꾸는 크기를 그대로 넘긴다');
    assert.deepEqual(log, ['shut', 'done'], '창을 먼저 닫고 범위를 바꾼다');
  } finally { A.dom = keep; }
});

test('발표 키: 열린 창의 close 알림이 늦게 와도 포커스는 새 장면에 남는다', () => {
  const keepDoc = globalThis.document;
  const keepDom = A.dom;
  const queue = [];
  const doc = { activeElement: null, contains: () => true, ls: {} };
  const spot = (name) => ({ name, focus() { doc.activeElement = this; } });
  const opener = spot('출처 단추');
  const title = spot('새 장면 제목');
  const sheet = fakeNode('dialog');
  // 창이 열릴 때 단 close 알림: 연 단추로 포커스를 돌려보낸다(ui.js buildSheet와 같다)
  sheet.addEventListener('close', () => opener.focus());
  sheet.close = () => { queue.push(() => sheet.fire('close')); };
  doc.querySelectorAll = () => [sheet];
  doc.addEventListener = (t, f) => { doc.ls[t] = f; };
  globalThis.document = doc;
  A.dom = { shut: (el) => el.close() };
  try {
    const act = new Proxy({}, { get: (_, k) => () => { if (k === 'judge') title.focus(); } });
    A.present.mount({ act, judged: () => false, openQr() {}, closeQr() {} });
    doc.ls.keydown({ key: '3', target: { tagName: 'BODY' }, preventDefault() {} });
    assert.equal(doc.activeElement, title);
    queue.splice(0).forEach((f) => f());
    assert.equal(doc.activeElement.name, '새 장면 제목');
  } finally { globalThis.document = keepDoc; A.dom = keepDom; }
});

test('온 손님 수 바로 바꾸기: 예약의 20%, 가정 30%, 시범 목표 50%를 사람 수로 센다', () => {
  assert.deepEqual(A.visit.shares(10), [
    { pct: 20, n: 2, tags: [] }, { pct: 30, n: 3, tags: ['guess'] }, { pct: 50, n: 5, tags: ['goal'] }
  ]);
  // 같은 수가 되면 한 칸으로 합치고, 그 칸에는 이름표를 달지 않는다
  assert.deepEqual(A.visit.shares(8), [{ pct: 20, n: 2, tags: [] }, { pct: 50, n: 4, tags: ['goal'] }]);
  // 예약이 5명보다 적으면 칸이 없다(1명 중 1명이 시범 목표가 되는 일이 없게)
  for (let p = 0; p < 5; p++) assert.deepEqual(A.visit.shares(p), [], p + '명');
  for (let p = 5; p <= 40; p++) {
    const list = A.visit.shares(p);
    const ns = list.map((x) => x.n);
    assert.equal(new Set(ns).size, ns.length, p + '명: 같은 수 두 칸');
    assert.ok(ns.every((n) => Number.isInteger(n) && n >= 0 && n <= p));
    // 이름표가 붙은 칸은 그 비율 하나만의 수이고, 가정 칸은 아무것도 누르지 않았을 때의 기본값과 같다
    list.forEach((x) => assert.ok(x.tags.length <= 1, p + '명: 이름표 둘'));
    const guess = list.find((x) => x.tags.includes('guess'));
    if (guess) assert.equal(guess.n, Math.round((p * 30) / 100));
    const goal = list.find((x) => x.tags.includes('goal'));
    if (goal) assert.equal(goal.n, Math.round(p / 2));
  }
});

test('예시 가게: 칸 하나씩 누르면 714원 모자라고, 6,954원, 22,290원 남는다', () => {
  const s = night('A');
  const profit = (n) => L.night(L.setPayments(s, n)).mine.profit;
  assert.deepEqual(A.visit.shares(L.night(s).mine.count).map((x) => profit(x.n)), [-714, 6954, 22290]);
  // 발표에서 −를 한 번 누른 수와 같고, 다음 밤 조언은 15명이다
  assert.equal(A.visit.advice(L.setPayments(s, 2), 'A').n, 15);
  assert.equal(A.copy.report.share(10, 3) + ' · ' + A.copy.report.shareTag.guess, '10명 중 3명 · 가정');
  assert.equal(A.copy.report.share(10, 5) + ' · ' + A.copy.report.shareTag.goal, '10명 중 5명 · 시범 목표');
});

test('가게에 왔어요: 말한 대로 보고서의 다녀간 손님이 한 명 는다', () => {
  const left = L.setVisit(L.setPayments(night('A'), 2), 'v1', 'left');
  const here = L.setVisit(left, 'v1', 'here');
  assert.equal(A.visit.row(here, 'A').came, A.visit.row(night('A'), 'A').came + 1);
  assert.match(A.copy.result.came('카페 A'), /^카페 A에 왔어요\. 사장님 보고서의 ‘다녀간 손님’에 한 명으로 세어졌어요\./);
  assert.ok(A.copy.result.came('카페 A').includes(A.copy.report.path.came));
  assert.match(A.copy.report.noShow, /예약하고 안 온 손님도 세어요/);
  assert.match(A.copy.result.offGuest, /20시 30분에 미리 알려 드려서 헛걸음하지 않아요\. 예약은 그대로 끝나고, 예약금이 있었다면 모두 돌려받아요/);
  // 같은 화면의 알림에서 헛걸음을 두 번 말하지 않는다
  assert.ok(!A.copy.notice.openNone.includes('헛걸음'));
});
