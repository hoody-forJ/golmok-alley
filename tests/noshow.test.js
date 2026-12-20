// 노쇼 막기 (FACTS_ADD A16): 규칙의 말이 정해진 그대로인지, 예약금 값과 글, 안 온 것으로 해 보기의 차례,
// 그리고 예약금이 돈 계산과 판정에 들어가지 않는지 본다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const f of ['brand', 'copy', 'noshow']) require('../js/' + f + '.js');
const A = globalThis.Alley;
const N = A.noshow;
const C = A.copy.noshow;
const ROOT = path.join(__dirname, '..');

test('규칙 창의 말은 A16 그대로다', () => {
  assert.equal(C.title, '할인과 예약 규칙');
  assert.deepEqual(C.groups.map((g) => g.title), ['한 사람이 안 올 때', '여럿이 한꺼번에 안 올 때']);
  assert.equal(C.groups[0].lines.length, 4);
  assert.equal(C.groups[1].lines.length, 5);
  assert.equal(C.groups[0].lines[2], '말없이 안 오면 처음에는 알림만 보내요. 두 번째부터는 14일 동안 예약할 수 없어요.');
  assert.equal(C.groups[1].lines[0], '한 번에 4명까지 예약해요. 5명부터는 예약금이 있어야 해요.');
  assert.equal(C.groups[1].lines[3], '10명 중 2명만 결제한 밤 다음에는 15명이 모여야 열어요.');
  assert.equal(C.foot, '시범 운영에서 정할 값이에요. 시연에서는 번호 확인과 결제를 하지 않아요.');
  assert.equal(A.copy.search.free, '무료예요. 못 가면 20시 30분 전에 취소해 주세요.');
});

test('물러난 문장과 벌칙 없다는 말이 화면 문구에 없다', () => {
  const t = fs.readFileSync(path.join(ROOT, 'js/copy.js'), 'utf8');
  assert.ok(!t.includes('못 가도 벌칙이 없어요'));
  assert.ok(!t.includes('결제도 벌칙도 없어요'));
  assert.ok(!t.includes('벌칙 없이'));
});

test('예약금은 없음, 1,000원, 2,000원, 3,000원 가운데서만 고른다', () => {
  N.reset();
  assert.deepEqual(C.amounts.map(C.won), ['없음', '1,000원', '2,000원', '3,000원']);
  assert.equal(N.depositOf('A'), 0);
  assert.equal(N.setDeposit('A', 2000), true);
  assert.equal(N.depositOf('A'), 2000);
  assert.equal(N.setDeposit('A', 2500), false);
  assert.equal(N.depositOf('A'), 2000);
  assert.equal(N.setDeposit('A', 0), true);
  assert.equal(N.depositOf('A'), 0);
  assert.equal(N.setDeposit('', 1000), false);
});

test('예약금이 없으면 손님 쪽 글은 그대로, 있으면 큰 단추와 아래 한 줄에 쓴다', () => {
  const go = A.copy.guest.goTo('카페 A');
  assert.equal(N.goText(go, 0), '카페 A 예약하기');
  assert.equal(N.noteText(A.copy.search.free, 0), A.copy.search.free);
  assert.equal(N.goText(go, 2000), '카페 A 예약하기 · 예약금 2,000원');
  assert.equal(N.noteText(A.copy.search.free, 2000), '예약금 2,000원은 오면 계산에서 빼요. 시연에서는 결제하지 않아요.');
  assert.equal(C.tag(C.won(1000)), '예약금 1,000원');
});

test('안 온 것으로 해 보기: 처음은 알림만, 둘째는 14일', () => {
  assert.equal(N.tryLine(0), '');
  assert.equal(N.nextTry(0), 1);
  assert.equal(N.tryLine(1), '이번에는 알림만 보내요. 한 번 더 말없이 안 오면 14일 동안 예약할 수 없어요.');
  assert.equal(N.nextTry(1), 2);
  assert.equal(N.nextTry(2), 2);
  assert.equal(N.tryLine(2), '14일 동안 예약할 수 없어요. 시연이라 실제로 막지는 않아요.');
});

test('예약금은 돈 계산, 판정, 보고서에 들어가지 않는다', () => {
  for (const f of ['engine', 'alley', 'suggest', 'report', 'decide', 'buyer']) {
    const t = fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8');
    assert.ok(!/noshow|deposit|예약금/.test(t), f);
  }
  const own = fs.readFileSync(path.join(ROOT, 'js/noshow.js'), 'utf8');
  assert.ok(!/setCondition|setMy|pledge\(|\.calc\(/.test(own));
});

test('사장님 화면의 예약금 도움말은 A16의 규칙 줄 그대로다', () => {
  assert.equal(C.depositHelp, '가게가 예약금을 걸 수 있어요. 오면 계산에서 빼고, 20시 30분 전에 취소하거나 가게가 못 여는 밤에는 모두 돌려받아요.');
  assert.ok(C.groups[0].lines.includes(C.depositHelp));
});

test('처음부터(발표의 1 키 포함)는 예약금과 안 온 것으로 해 보기를 처음으로 돌린다', () => {
  N.reset();
  N.setDeposit('A', 1000);
  N.reset();
  assert.equal(N.depositOf('A'), 0);
  const main = fs.readFileSync(path.join(ROOT, 'js/main.js'), 'utf8');
  const body = main.slice(main.indexOf('function restart('), main.indexOf('state = newNight();', main.indexOf('function restart(')));
  assert.match(body, /A\.noshow\.reset\(\)/);
});

test('Cafe A only, no charge, separate discounts', () => {
  const a = {id:'A',trade:'cafe'};
  N.reset();
  assert.equal(N.pilot(a), false);
  N.setDeposit('A',2000);
  assert.equal(N.pilot(a), false);
  N.setDeposit('A',3000);
  N.setDeposit('B',3000);
  assert.equal(N.pilot(a), true);
  assert.equal(N.pilot({...a,id:'B'}), false);
  assert.equal(N.pilot({...a,trade:'goods'}), false);
  assert.deepEqual(N.quote(500), {less:3500,bill:15500,total:18500});
  assert.deepEqual(N.quote(1000), {less:4000,bill:15000,total:18000});
  assert.throws(()=>N.quote(2000));
  N.reset();
});
