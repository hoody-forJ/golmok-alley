// js/suggest.js 시험. 명세 2.1의 숫자를 그대로 확인한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/suggest.js');

const base = { trade: 'cafe', big: false, stayer: 'owner', people: 1 };
const calc = (patch) => S.calc(Object.assign({}, base, patch));

test('카페, 5인 미만, 사장 1명', () => {
  const r = calc({});
  assert.equal(r.ready, true);
  assert.equal(r.ticket, 14224);
  assert.equal(r.costRate, 0.407);
  assert.equal(r.left, 7668);
  assert.equal(r.wageMin, 16050);
  assert.equal(r.wageMax, 16050);
  assert.equal(r.needMin, 3);
  assert.equal(r.needMax, 3);
  assert.equal(r.visitRate, 0.3);
  assert.equal(r.pledges, 10);
});

test('카페, 5인 이상, 직원 1명: 야간과 연장 가산', () => {
  const r = calc({ big: true, stayer: 'staff' });
  assert.deepEqual([r.wageMin, r.wageMax, r.needMin, r.needMax, r.visitRate, r.pledges], [24075, 32100, 4, 5, 0.3, 17]);
});

test('디저트, 5인 미만, 사장 1명: 7054.5는 7055로 올린다', () => {
  const r = calc({ trade: 'dessert' });
  assert.deepEqual([r.ticket, r.left, r.wageMax, r.needMax, r.pledges], [13086, 7055, 16050, 3, 10]);
});

test('식당, 5인 미만, 사장 2명', () => {
  const r = calc({ trade: 'food', people: 2 });
  assert.deepEqual([r.ticket, r.left, r.wageMin, r.wageMax, r.needMin, r.needMax, r.pledges], [62976, 33950, 32100, 32100, 1, 1, 4]);
});

test('식당, 5인 이상, 직원 2명', () => {
  const r = calc({ trade: 'food', people: 2, big: true, stayer: 'staff' });
  assert.deepEqual([r.wageMin, r.wageMax, r.needMin, r.needMax, r.pledges], [48150, 64200, 2, 2, 7]);
});

test('카페 2명: 5인 미만 사장, 5인 이상 직원', () => {
  const a = calc({ people: 2 });
  assert.deepEqual([a.wageMax, a.needMin, a.needMax, a.pledges], [32100, 5, 5, 17]);
  const b = calc({ people: 2, big: true, stayer: 'staff' });
  assert.deepEqual([b.wageMin, b.wageMax, b.needMin, b.needMax, b.required, b.pledges], [48150, 64200, 7, 9, 30, null]);
  assert.equal(b.over, true);
});

test('가산은 5인 이상 가게의 직원에게만 붙는다', () => {
  for (const [big, stayer] of [[false, 'owner'], [true, 'owner'], [false, 'staff']]) {
    const r = calc({ big, stayer });
    assert.equal(r.wageMin, 16050);
    assert.equal(r.wageMax, 16050);
    assert.equal(r.visitRate, 0.3);
  }
});

test('소품점은 결제 금액과 원가 비율이 둘 다 맞아야 계산한다', () => {
  const goods = (ticket, costRate) => calc({ trade: 'goods', ticket, costRate });
  const nulls = ['ticket', 'costRate', 'left', 'wageMin', 'wageMax', 'needMin', 'needMax', 'visitRate', 'pledges'];
  const notReady = [[undefined, undefined], [20000, undefined], [undefined, 0.5], [999, 0.5], [1000001, 0.5],
    [20000, -0.01], [20000, 0.96], [NaN, 0.5], [20000, NaN], ['20000', 0.5], [20000, '0.5'], [Infinity, 0.5], [null, null]];
  for (const [t, c] of notReady) {
    const r = goods(t, c);
    assert.equal(r.ready, false, String(t) + ' ' + String(c));
    for (const k of nulls) assert.equal(r[k], null, k);
  }
  const r = goods(20000, 0.5);
  assert.equal(r.ready, true);
  assert.equal(r.left, 9091);
  assert.equal(r.needMax, 2);
  assert.equal(r.pledges, 7);
  assert.equal(goods(1000, 0).ready, true);
  assert.equal(goods(1000000, 0.95).ready, true);
  assert.equal(goods(1000, 0.95).left, 45);
});

test('소품점이 아닌 업종은 입력한 금액과 원가를 쓰지 않는다', () => {
  for (const trade of ['cafe', 'dessert', 'food']) {
    const plain = calc({ trade });
    const odd = calc({ trade, ticket: 99999, costRate: 0.9 });
    assert.deepEqual(odd, plain);
    assert.equal(plain.costRate, S.FOOD_COST);
    assert.equal(plain.ticket, S.TRADES[trade].ticket);
  }
});

test('한도를 넘는 조건은 필요한 예약과 예상 부족액을 보여 주되 추천하지 않는다', () => {
  const over = calc({ trade: 'goods', ticket: 3000, costRate: 0.5 });
  assert.equal(over.pledges, null);
  assert.equal(over.required, 40);
  assert.equal(over.shortfall, 7866);
  const limit = calc({ trade: 'goods', ticket: 6000, costRate: 0.5 });
  assert.equal(limit.pledges, 20);
  assert.equal(limit.shortfall, 0);
  assert.equal(calc({ trade: 'goods', ticket: 5000, costRate: 0.6 }).required, 30);
});

test('오는 비율은 인건비와 상관없이 30%이고, 20%와 50%일 때를 나란히 보여 준다', () => {
  assert.deepEqual(calc({}).compare, [{ pct: 20, pledges: 15 }, { pct: 30, pledges: 10 }, { pct: 50, pledges: 6 }]);
  const r = calc({ big: true, stayer: 'staff' });
  assert.equal(r.visitRate, 0.3);
  assert.deepEqual(r.compare.map((x) => x.pledges), [25, 17, 10]);
  assert.deepEqual(calc({ trade: 'goods' }).compare, []);
});

test('예약 수는 정수 계산과 같고 20건이 넘으면 제안을 멈춘다', () => {
  const tickets = [1000, 1234, 5000, 9999, 14224, 33333, 62976, 100000, 999999];
  const costs = [0, 0.1, 0.25, 0.3, 0.407, 0.5, 0.7, 0.9, 0.95];
  for (const trade of Object.keys(S.TRADES)) {
    for (const big of [false, true]) {
      for (const stayer of ['owner', 'staff']) {
        for (const people of [1, 2]) {
          for (const ticket of tickets) {
            for (const costRate of costs) {
              const r = S.calc({ trade, big, stayer, people, ticket, costRate });
              const rate10 = 3;
              // 가장 작은 n: n * 남는 돈 >= 인건비
              let n = 1;
              while (n * r.left < r.wageMin) n += 1;
              assert.equal(r.needMin, n);
              n = 1;
              while (n * r.left < r.wageMax) n += 1;
              assert.equal(r.needMax, n);
              // 가장 작은 p: p * 오는 비율 >= 필요한 결제
              let p = 1;
              while (p * rate10 < r.needMax * 10) p += 1;
              assert.equal(r.required, p);
              assert.equal(r.pledges, p > 20 ? null : p);
              assert.equal(r.over, p > 20);
              assert.ok(Number.isInteger(r.left) && r.left > 0);
            }
          }
        }
      }
    }
  }
});

test('사람 수가 없거나 이상하면 업종의 기본 인원으로 본다', () => {
  assert.equal(S.calc({ trade: 'food', big: false, stayer: 'owner' }).wageMax, 32100);
  assert.equal(S.calc({ trade: 'cafe', big: false, stayer: 'owner', people: 3 }).wageMax, 16050);
  assert.equal(S.calc({ trade: 'cafe', big: 'yes', stayer: 'staff', people: 1 }).wageMax, 16050);
});

test('엉뚱한 입력에도 멈추지 않는다', () => {
  for (const input of [undefined, null, 0, 'cafe', [], {}, { trade: 'bar' }, { trade: 'toString' }, { trade: '__proto__' }, { trade: NaN }]) {
    const r = S.calc(input);
    assert.equal(r.ready, false);
    assert.equal(r.pledges, null);
  }
});

test('입력을 바꾸지 않고 업종 표는 바꿀 수 없다', () => {
  const input = Object.freeze({ trade: 'goods', big: true, stayer: 'staff', people: 2, ticket: 30000, costRate: 0.4 });
  const r = S.calc(input);
  assert.equal(r.ready, true);
  assert.ok(Object.isFrozen(S.TRADES) && Object.isFrozen(S.TRADES.cafe));
});

test('두 사람이 남아 한도를 넘으면 한 사람일 때의 예약 수를 알려 준다', () => {
  const { calc, alone, TRADES } = globalThis.Alley.suggest;
  const two = { trade: 'cafe', big: true, stayer: 'staff', people: 2 };
  assert.deepEqual([calc(two).over, calc(two).required], [true, 30]);
  assert.equal(alone(two), calc({ ...two, people: 1 }).pledges);
  assert.equal(alone({ ...two, people: 1 }), null);
  // 공공 통계로 계산하는 업종에는 막다른 길이 없다
  for (const trade of Object.keys(TRADES)) for (const big of [true, false]) for (const stayer of ['owner', 'staff']) {
    const my = { trade, big, stayer, people: 2 };
    if (calc(my).over) assert.ok(alone(my) >= 1, JSON.stringify(my));
  }
});
