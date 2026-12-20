// 가게가 늦게 열 때 몇 건의 예약을 걸면 좋을지 계산한다.
// 소수 계산에서 생기는 오차를 피하려고 나눗셈 앞까지는 정수로 계산한다.
(function (A) {
  const TRADES = Object.freeze({
    cafe: Object.freeze({ name: '카페', ticket: 14224, stat: '커피·음료', people: 1 }),
    dessert: Object.freeze({ name: '디저트', ticket: 13086, stat: '제과점', people: 1 }),
    food: Object.freeze({ name: '식당', ticket: 62976, stat: '한식음식점', people: 2 }),
    goods: Object.freeze({ name: '소품점', ticket: null, stat: null, people: 1 })
  });
  const HOURLY_WAGE = 10700;
  const EXTRA_HOURS = 1.5;
  const VAT = 1.1;
  const FOOD_COST = 0.407;
  const MAX_PLEDGES = 20;
  // 예약한 사람 100명 중 오는 사람. 잰 값이 아니라 가정이고, 어느 가게나 같다
  const VISIT_PCT = 30;
  const COMPARE_PCT = [20, 30, 50];
  const TICKET_MIN = 1000;
  const TICKET_MAX = 1000000;
  const COST_MAX = 0.95;

  const isTrade = (t) => typeof t === 'string' && Object.prototype.hasOwnProperty.call(TRADES, t);
  const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
  // 올림 나눗셈을 정수로 한다
  const ceilDiv = (a, b) => Math.floor((a + b - 1) / b);

  const validTicket = (n) => isNum(n) && n >= TICKET_MIN && n <= TICKET_MAX;
  const validCost = (n) => isNum(n) && n >= 0 && n <= COST_MAX;

  // 부가세와 원가를 뺀 결제 1건의 남는 돈. 원가 비율은 백만분율 정수로 바꿔 계산한다
  function leftOf(ticket, costRate) {
    const ppm = Math.round(costRate * 1e6);
    return Math.round((ticket * (1e6 - ppm)) / (VAT * 1e6));
  }

  // 1시간 30분 더 남는 사람의 인건비. 5인 이상 가게에서 직원이 남을 때만 가산한다
  function wagesOf(people, premium) {
    const base = HOURLY_WAGE * EXTRA_HOURS * people;
    return premium ? { min: (base * 3) / 2, max: base * 2 } : { min: base, max: base };
  }

  function empty() {
    return { ready: false, ticket: null, costRate: null, left: null, wageMin: null, wageMax: null,
      needMin: null, needMax: null, visitRate: null, pledges: null, required: null,
      over: false, shortfall: null, compare: [] };
  }

  // 예약한 사람 100명 중 pct명이 온다고 볼 때, 결제 need건에 필요한 예약 수
  const pledgesFor = (need, pct) => ceilDiv(need * 100, pct);

  function calc(input) {
    const o = input && typeof input === 'object' ? input : {};
    if (!isTrade(o.trade)) return empty();
    const trade = TRADES[o.trade];
    // own: 성수의 평균 대신 사장님이 직접 넣은 금액으로 계산한다. 소품점은 통계가 없어 언제나 직접 넣는다
    const own = o.trade === 'goods' || o.own === true;
    const ticket = own ? o.ticket : trade.ticket;
    const costRate = own ? o.costRate : FOOD_COST;
    if (!validTicket(ticket) || !validCost(costRate)) return empty();

    const people = o.people === 1 || o.people === 2 ? o.people : trade.people;
    const premium = o.stayer === 'staff' && o.big === true;
    const left = leftOf(ticket, costRate);
    const wage = wagesOf(people, premium);
    const needMin = ceilDiv(wage.min, left);
    const needMax = ceilDiv(wage.max, left);
    // 한도는 화면에서 다룰 수 있는 수다. 손해를 메우는 데 필요한 수를 자르지 않는다.
    const required = pledgesFor(needMax, VISIT_PCT);
    const over = required > MAX_PLEDGES;
    const pledges = over ? null : required;
    const shortfall = Math.max(0, wage.max - left * MAX_PLEDGES * VISIT_PCT / 100);
    const compare = COMPARE_PCT.map((pct) => ({ pct, pledges: pledgesFor(needMax, pct) }));
    return { ready: true, ticket, costRate, left, wageMin: wage.min, wageMax: wage.max,
      needMin, needMax, visitRate: VISIT_PCT / 100, pledges, required, over, shortfall, compare };
  }

  // 두 사람이 남아 한도를 넘었을 때, 한 사람이면 되는 예약 수. 그래도 넘거나 이미 한 사람이면 null
  function alone(input) {
    const now = calc(input);
    if (!now.over) return null;
    const one = calc(Object.assign({}, input, { people: 1 }));
    return one.ready && !one.over ? one.pledges : null;
  }

  A.suggest = { TRADES, HOURLY_WAGE, EXTRA_HOURS, VAT, FOOD_COST, MAX_PLEDGES, VISIT_PCT,
    TICKET_MIN, TICKET_MAX, COST_MAX, calc, alone, isTrade, validTicket, validCost };
  if (typeof module !== 'undefined') module.exports = A.suggest;
})(globalThis.Alley = globalThis.Alley || {});
