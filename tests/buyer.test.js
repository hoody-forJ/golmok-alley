// 상인회·자치구용 보고서: 여덟 곳의 막대, 물어본 답, 이용료 카드, 8주 뒤 결정의 두 예시 단추
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const f of ['brand', 'copy', 'nights', 'survey', 'towns', 'about', 'buyer']) require('../js/' + f + '.js');
const A = globalThis.Alley;
const ROOT = path.join(__dirname, '..');

test('여덟 곳: 주어진 차례와 값이고, 성수 줄은 다섯 밤 기록의 평균과 같다', () => {
  const T = A.towns;
  assert.deepEqual(T.rows.map((r) => [r.place, r.pop, r.pay]), [
    ['성수카페거리', 55.8, 24.0], ['연남동', 80.8, 28.1], ['혜화역', 68.1, 32.0], ['신촌·이대역', 79.8, 37.0],
    ['가로수길', 66.1, 43.8], ['홍대 관광특구', 69.8, 49.3], ['수유역', 86.7, 53.7], ['건대입구역', 86.8, 55.4]]);
  const seongsu = T.rows.find((r) => r.place === A.nights.place);
  assert.ok(seongsu, '다섯 밤 기록의 장소가 여덟 곳에 있다');
  assert.equal(Math.round(seongsu.pop), A.about.mean(A.nights, 'popRatio'));
  assert.equal(Math.round(seongsu.pay), A.about.mean(A.nights, 'payRatio'));
  // 사람 쪽은 밤마다의 값을 평균한 그대로다
  const raw = A.nights.nights.reduce((s, q) => s + q.popRatio, 0) / A.nights.nights.length;
  assert.equal(raw.toFixed(1), seongsu.pop.toFixed(1));
  // 두 값 모두 밤마다 반올림 전 비율(밤 ÷ 저녁)의 평균과 소수 한 자리까지 같다
  const exact = (n, e) => (A.nights.nights.reduce((s, q) => s + (q[n] * 100) / q[e], 0) / A.nights.nights.length).toFixed(1);
  assert.equal(exact('popNight', 'popEve'), seongsu.pop.toFixed(1));
  assert.equal(exact('payNight', 'payEve'), seongsu.pay.toFixed(1));
  // 여덟 곳 기록의 날짜는 다섯 밤의 날짜와 같다
  assert.ok(T.period.includes(A.nights.nights.map((q) => Number(q.date.slice(8))).join('·') + '일'), T.period);
  // 결제가 남는 비율이 가장 낮은 곳이 시범 제안, 그다음이 다음 후보
  const byPay = [...T.rows].sort((a, b) => a.pay - b.pay);
  assert.equal(byPay[0].place, T.pilot);
  assert.equal(byPay[1].place, T.next);
  assert.equal(T.source, '서울시 실시간 도시데이터 OA-21285');
  assert.equal(T.period, '2026년 12월 5·6·7·8·15일 직접 기록');
});

test('여덟 곳의 글: 값은 글로도 적고, 저희가 고른 곳이라고 밝힌다', () => {
  const c = A.copy.towns;
  assert.equal(c.value(24.0) + '%', '24.0%');
  assert.equal(c.pick('성수카페거리', '연남동', '혜화역'), '성수카페거리는 결제가 남는 비율이 여덟 곳 중 가장 낮아요. 같은 잣대로 다음 후보는 연남동, 그다음은 혜화역이에요.');
  assert.match(c.fine.join(' '), /저희가 골랐어요/);
  assert.match(c.fine.join(' '), /신한카드 내국인/);
});

test('8주 뒤 결정: 목표를 모두 이루는 가장 작은 수는 넓히기 4개 중 4개', () => {
  const g = A.buyer.goalValues();
  assert.deepEqual(g, { nights: 8, visits: 50, noloss: 14, again: 12 });
  assert.deepEqual(A.buyer.decide(g), { passed: 4, all: 4, step: 'grow' });
  // 한 칸만 내려도 그 목표는 못 채운다: 정말 가장 작은 수다
  for (const x of A.copy.buyer.goalList) assert.equal(A.buyer.decide({ ...g, [x.id]: g[x.id] - x.step }).passed, 3, x.id);
  assert.deepEqual(A.buyer.decide(A.buyer.firstValues()), { passed: 3, all: 4, step: 'fix' });
  const c = A.copy.buyer;
  assert.equal(c.presetGoal, '목표를 모두 이루면');
  assert.equal(c.presetFirst, '처음 예시로');
  assert.match(c.sampleLine, /예시.*30%/);
});

test('이용료 카드: 제안 · 협의 전이고, 전체 규모는 가정의 가장 큰 값이다', () => {
  const c = A.copy.buyer;
  assert.equal(c.feeTag, '제안 · 협의 전');
  const all = JSON.stringify([c.fee, c.feeMax, c.feeSteps, c.feeMaxTitle, c.feeMaxNote]);
  for (const n of ['300만~500만 원', '6만~10만 원', '140만 원', '107만 원', '19.5만 원', '10만 원', '160만~360만 원', '3,000만~5,000만 원', '1,400만 원',
    '1,600만~3,600만 원', '2억 2,500만~3억 7,500만 원', '70억~117억 원', '2,336곳', '75곳', '2,000만~4,000만 원', '서울신용보증재단', '신한카드', '25곳']) assert.ok(all.includes(n), n);
  assert.match(c.feeMaxTitle, /가정/);
  assert.match(c.feeMaxNote, /예상이 아니라/);
  assert.equal(c.fee[0][2], '가게와 손님은 내지 않아요.');
  // 계산: 300만~500만 원을 50밤으로 나누면 6만~10만 원
  assert.deepEqual([3000000 / 50, 5000000 / 50], [60000, 100000]);
});

test('이 보기의 글에 쓰지 않기로 한 말과 가게의 말이 없다', () => {
  const words = ['최초', '유일', '손익분기', '완화', '분산', '협약', '제휴', '확정', 'MOU', '실시간으로', '100%', '전환율', '입증', '증명', 'ROI', 'TAM', 'B2G', 'B2C', 'PoC', '노쇼', '죄수의 딜레마',
    '포인트', '스탬프', '보증금', '벌금', '선결제', '합의', '참여 확정'];
  const c = A.copy;
  const text = JSON.stringify([c.buyer, c.towns, c.survey.title, c.survey.fine, A.survey.lines(), A.towns]);
  for (const w of words) assert.ok(!text.includes(w), w);
  // 가게가 쓴 말은 앱에 옮기지 않는다. 다른 구의 답도 넣지 않는다
  for (const f of fs.readdirSync(path.join(ROOT, 'js')).filter((x) => x.endsWith('.js'))) {
    const t = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
    for (const w of ['최대 9시', '불이 꺼져', '거주지를 제외']) assert.ok(!t.includes(w), f + ': ' + w);
  }
  assert.ok(!JSON.stringify(A.survey.data).includes('혜화'));
});

test('물어본 답은 상인회·자치구용 보기에만 쓴다', () => {
  for (const f of ['js/about.js', 'js/report.js']) assert.ok(!fs.readFileSync(path.join(ROOT, f), 'utf8').includes('A.survey'), f);
  assert.ok(fs.readFileSync(path.join(ROOT, 'js/buyer.js'), 'utf8').includes('A.survey.lines()'));
  assert.ok(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('js/towns.js'));
});
