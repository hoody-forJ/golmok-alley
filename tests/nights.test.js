// js/nights.js의 비율을 원래 배열에서 다시 계산해 틀린 데이터 파일을 잡는다.
// 계산 규칙은 data/build_nights.py와 같다. 밤의 수가 늘어도 그대로 돌아간다.
const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/brand.js');
const copy = require('../js/copy.js');
const N = require('../js/nights.js');
require('../js/sources.js');
const charts = require('../js/charts.js');
const report = require('../js/report.js');

// 파이썬 round()처럼 딱 반일 때는 짝수 쪽으로 반올림한다.
function pyRound(x) {
  const r = Math.round(x);
  return Math.abs(x - Math.trunc(x)) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

function recompute(n, hiddenMax) {
  const mid = (part) => part.reduce((s, p) => s + (p[1] + p[2]) / 2, 0) / part.length;
  const popEve = mid(n.pop.filter((p) => p[0] < 240));
  const popNight = mid(n.pop.filter((p) => p[0] >= 240));
  const eve = n.pay.slice(0, 24).reduce((s, w) => s + w[1], 0) / 4;
  const observed = n.pay.slice(24).filter(([,v]) => v !== null);
  const night = observed.reduce((s, w) => s + w[1], 0) * 6 / observed.length;
  const nightMax = observed.reduce((s, w) => s + w[1] + hiddenMax * w[2], 0) * 6 / observed.length;
  return {
    popEve, popNight, eve, night, nightMax,
    out: {
      popEve: pyRound(popEve), popNight: pyRound(popNight), popRatio: pyRound(100 * popNight / popEve),
      payEve: pyRound(eve), payNight: pyRound(night), payRatio: pyRound(100 * night / eve),
      payRatioMax: pyRound(100 * nightMax / eve)
    }
  };
}

test('밤이 하나 이상 있고 모양이 맞다', () => {
  assert.ok(Array.isArray(N.nights) && N.nights.length >= 1);
  assert.equal(typeof N.place, 'string');
  assert.ok(Number.isInteger(N.hiddenMax) && N.hiddenMax >= 1);
  assert.ok(Array.isArray(N.food) && N.food.length >= 1);
  assert.match(N.from, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.match(N.to, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  for (const g of N.gaps) {
    assert.match(g[0], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    assert.match(g[1], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    assert.ok(g[1] > g[0] && g[2] > 1);
  }
  const dates = N.nights.map((n) => n.date);
  assert.deepEqual([...dates].sort(), dates, '날짜 순서');
  assert.equal(new Set(dates).size, dates.length, '같은 날이 두 번');
  for (const n of N.nights) {
    assert.match(n.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal('일월화수목금토'[new Date(n.date + 'T12:00:00Z').getUTCDay()], n.dow, n.date + ' 요일');
    assert.equal(typeof n.rain, 'boolean');
    assert.ok(['여유', '보통', '약간 붐빔', '붐빔'].includes(n.crowd), n.date + ' 혼잡도');
    assert.ok(n.pop.length >= 80, n.date + ' 인구 기록 수');
    let last = -1;
    for (const [m, lo, hi] of n.pop) {
      assert.ok(Number.isInteger(m) && m > last && m < 420 && m % 5 === 0, n.date + ' 인구 시각 ' + m);
      assert.ok(Number.isFinite(lo) && Number.isFinite(hi) && lo >= 0 && hi >= lo, n.date + ' 인구 범위 ' + m);
      last = m;
    }
    assert.ok(n.pop.some((p) => p[0] < 240) && n.pop.some((p) => p[0] >= 240), n.date + ' 저녁과 밤 모두 있음');
    assert.equal(n.pay.length, 42, n.date + ' 결제 구간 수');
    n.pay.forEach(([m, v, hidden], i) => {
      assert.equal(m, i * 10, n.date + ' 결제 시각');
      assert.ok(v === null || (Number.isInteger(v) && v >= 0), n.date + ' 결제 값 ' + m);
      assert.ok(Number.isInteger(hidden) && hidden >= 0 && hidden <= N.food.length, n.date + ' 가려진 업종 ' + m);
      if (v === null) assert.equal(hidden, 0, n.date + ' 미기록 시각에는 비공개 업종 수를 추정하지 않음 ' + m);
      if (i < 24) assert.notEqual(v, null, n.date + ' 저녁 결제가 비어 있음 ' + m);
    });
  }
});

test('popRatio, payRatio, payRatioMax를 원래 배열에서 다시 계산하면 같다', () => {
  for (const n of N.nights) {
    const { out } = recompute(n, N.hiddenMax);
    for (const key of Object.keys(out)) assert.equal(n[key], out[key], n.date + ' ' + key);
  }
});

test('range는 모든 밤의 최솟값과 최댓값이다', () => {
  for (const key of ['popRatio', 'payRatio', 'payRatioMax']) {
    const vals = N.nights.map((n) => n[key]);
    assert.deepEqual(N.range[key], [Math.min(...vals), Math.max(...vals)], key);
  }
});

test("제목 '밤에는 사람보다 결제가 더 크게 줄어요'가 모든 밤에 맞다, 기록된 칸에서 비공개 업종당 3건을 가정해도", () => {
  for (const n of N.nights) {
    const r = recompute(n, N.hiddenMax);
    assert.ok(r.night / r.eve < r.popNight / r.popEve, n.date + ' 결제 비율 < 인구 비율');
    assert.ok(r.nightMax / r.eve < r.popNight / r.popEve, n.date + ' 최대 결제 비율 < 인구 비율');
    assert.ok(n.payRatio < n.popRatio && n.payRatioMax < n.popRatio, n.date + ' 보이는 숫자로도');
    assert.ok(n.payRatio <= n.payRatioMax, n.date + ' 최대가 보이는 값보다 작음');
  }
  assert.ok(N.range.payRatioMax[1] < N.range.popRatio[0], '가장 큰 결제 비율 < 가장 작은 인구 비율');
});

test('보고서 문구가 데이터로 바르게 만들어진다', () => {
  const n = N.nights[0];
  const body = copy.report.realBody(n);
  assert.ok(body.includes(n.popRatio + '%') && body.includes(n.payRatio + '%'));
  const range = copy.report.realRange(N.nights.length, N.range);
  assert.ok(range.includes(N.nights.length + '일'));
  const collected = copy.report.collected(N);
  assert.ok(collected.length > 20 && !collected.includes('undefined') && !collected.includes('NaN'));
});

test('표의 숫자는 그래프와 비율에 쓴 숫자와 같다', () => {
  for (const n of N.nights) {
    const r = recompute(n, N.hiddenMax);
    const t = report.data.payRows(n);
    assert.equal(t.rows.length, 7);
    const eveSum = t.rows.slice(0, 4).reduce((s, x) => s + x.sum, 0);
    const nightSum = t.rows.slice(4).reduce((s, x) => s + x.sum, 0);
    assert.equal(eveSum / 4, r.eve, n.date + ' 저녁 시간당');
    const seen = n.pay.slice(24).filter((w) => w[1] !== null).length;
    assert.equal(nightSum * 6 / seen, r.night, n.date + ' 밤 기록 기준 시간당');
    assert.equal(t.rows.reduce((s, row) => s + row.missing, 0), 18 - seen);
    assert.equal(t.eve, n.payEve);
    assert.equal(t.night, n.payNight);
    // 화면의 문장(빈 시각을 빼고 비공개 업종당 3건 가정)을 표에 있는 수만으로 다시 계산할 수 있어야 한다
    const hiddenCount = n.pay.reduce((s, w) => s + w[2], 0);
    assert.equal(t.rows.reduce((s, x) => s + x.hidden, 0), hiddenCount, n.date + ' 공개 안 된 값의 수');
    const nightHidden = t.rows.slice(4).reduce((s, x) => s + x.hidden, 0);
    assert.equal(Math.round(100 * (nightSum + N.hiddenMax * nightHidden) * 6 / seen / (eveSum / 4)), n.payRatioMax, n.date + ' 최대 비율');
    const p = report.data.popRows(n);
    assert.equal(p.rows.length, 14);
    p.rows.forEach((row, i) => assert.equal(row.min, i * 30));
    assert.equal(p.eve, n.popEve);
    assert.equal(p.night, n.popNight);
    const m = report.data.means(n);
    assert.ok(Math.abs(m.payEve10 * 6 - r.eve) < 1e-9 && Math.abs(m.payNight10 * 6 - r.night) < 1e-9);
    assert.ok(Math.abs(m.popEve - r.popEve) < 1e-9 && Math.abs(m.popNight - r.popNight) < 1e-9);
  }
});

test('보고서가 쓰는 문구가 copy.js에 모두 있다', () => {
  const R = copy.report, X = copy.reportMore;
  const texts = ['title', 'tonight', 'opened', 'until', 'untilValue', 'untilNone', 'pledges', 'openedNone', 'visits', 'visitsNote',
    'sales', 'afterCost', 'afterCostGoods', 'wage', 'profitNote', 'realTitle', 'realTitlePlain', 'realSo', 'indexTitle', 'indexPop', 'indexPay',
    'popUnit', 'popNote', 'payTitle', 'payUnit', 'payNote', 'hiddenMark', 'evening', 'night', 'average', 'rain', 'dry',
    'table', 'tableTime', 'tablePop', 'tablePay', 'payTableTitle', 'otherRatio', 'again'];
  const fns = ['openedValue', 'pledgesValue', 'mineOpen', 'mineClosed', 'popTitle', 'visitsValue', 'rate', 'rateValue', 'plus', 'minus', 'realBody', 'realRange',
    'indexMax', 'hidden', 'crowd', 'nightLabel', 'collected'];
  for (const k of texts) assert.equal(typeof R[k], 'string', 'report.' + k);
  for (const k of fns) assert.equal(typeof R[k], 'function', 'report.' + k);
  for (const k of ['mean', 'moneyNone', 'tableHidden', 'tableMean']) assert.equal(typeof X[k], 'string', 'reportMore.' + k);
  assert.equal(typeof X.clock, 'function');
  for (const k of ['virtual', 'real']) assert.equal(typeof copy.tag[k], 'string');
  // 제안서의 예: 다녀간 손님 3명, 방문율 30%, 22시 이후 매출 42,672원
  assert.equal(R.visitsValue(3), '3명');
  assert.equal(R.rate(10), '온 비율 (예약 10건 중)');
  assert.equal(R.rateValue(30), '30%');
  assert.equal(copy.won(42672), '42,672원');
  assert.equal(X.clock(0), '17시');
  assert.equal(X.clock(270), '21시 30분');
});

test("'저녁을 100으로 보면' 막대의 끝값: 보통 100, 밤이 저녁보다 큰 날이 있으면 50 단위로 늘린다", () => {
  assert.equal(report.data.indexTop(N.nights), 100);
  const big = (pop, pay, max) => ({ popRatio: pop, payRatio: pay, payRatioMax: max });
  assert.equal(report.data.indexTop([big(54, 20, 30), big(100, 40, 60)]), 100);
  assert.equal(report.data.indexTop([big(54, 20, 30), big(101, 40, 60)]), 150);
  assert.equal(report.data.indexTop([big(140, 0, 20)]), 150);
  assert.equal(report.data.indexTop([big(60, 30, 210)]), 250);
});

test('줄바꿈 고치기: 시각과 괄호는 붙이고, 자료 이름은 붙임표에서 끊지 않는다', () => {
  const WJ = '⁠';
  const keep = report.data.keep, name = report.data.dataName;
  assert.equal(keep('23시 30분까지'), '23시 30분까지');
  assert.equal(keep('저녁(17~21시)을'), '저녁' + WJ + '(17' + WJ + '~' + WJ + '21시)을');
  assert.equal(keep('밤 (괄호)'), '밤 (괄호)');
  assert.equal(keep('저녁의 53%였고 24%, 10%'), '저녁의 53%' + WJ + '였고 24%, 10%');
  const n = name('상권분석서비스(길단위인구-상권)');
  assert.equal(n, '상권분석서비스​(길단위인구-' + WJ + '상권)');
  // 보이지 않는 글자를 빼면 원래 글자와 같다
  assert.equal(n.replace(/[⁠​]/g, ''), '상권분석서비스(길단위인구-상권)');
  assert.equal(keep(copy.report.indexTitle).replace(/[⁠ ]/g, (c) => (c === ' ' ? ' ' : '')), copy.report.indexTitle);
});

test('눈금은 두세 칸이고 값을 모두 담는다', () => {
  for (const v of [1, 7, 12, 38000, 82, 99, 100, 101, 4999, 26000]) {
    const s = charts.niceScale(v);
    assert.ok(s.max >= v, v + ' 담기');
    const steps = Math.round(s.max / s.step);
    assert.ok(steps >= 2 && steps <= 3, v + ' 칸 수 ' + steps);
  }
  assert.deepEqual(charts.niceScale(38000), { max: 40000, step: 20000 });
  assert.deepEqual(charts.niceScale(82), { max: 100, step: 50 });
});

test('12월 저장본에서 전체 시각 누락과 업종 비공개를 나눠 비교한다', () => {
  const ref = N.nights.find(n => n.date === '2026-12-15');
  if (!ref) return;
  assert.equal(ref.payRatio, 28);
  assert.equal(ref.payRatioMax, 37);
  assert.deepEqual(report.data.extension(ref), { pop: '50.0', pay: '13.4', observed: 9 });
  assert.doesNotMatch(copy.report.hidden(37,ref), /최대/);
  assert.match(copy.report.collected(N), /22:54/);
});
test('미기록 구간이 있는 연장 시간에는 관측 칸 수를 함께 계산한다', () => {
  const ref = N.nights.find(n => n.date === '2026-12-06');
  if (ref) assert.equal(report.data.extension(ref).observed, 7);
});
