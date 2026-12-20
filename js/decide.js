// 보고서의 끝: 이 밤의 결과로 다음 밤을 고른다. 같은 조건으로 한 번 더, 조건 바꾸기, 쉬기.
// 어느 것이 낫다고 정해 주지 않는다. 가게가 고르면 그대로 한다.
(function (A) {
  const L = () => A.alley;
  const mineOf = (state) => state.shops.find((s) => s.mine);

  // 범위 안 가게가 다섯 곳보다 적으면 어떤 조건으로도 함께 열 수 없다
  const few = (state) => state.shops.length < L().MIN_OPEN;

  // 바꿀 값. 못 연 밤이면 모자랐던 만큼 낮춘다. 열었던 밤이면 보고서의 조언을 따르고, 조언이 그대로이면 한 명 낮춘다.
  // 바꿀 수 없으면 null
  function changed(state) {
    const mine = mineOf(state);
    const off = state.result && state.result.off[mine.id];
    // 이웃이 모자란 밤에는 내 예약 수를 낮춰도 열리지 않는다
    if (few(state) || (off && off.reason === 'shops' && mine.k <= L().K_MIN)) return null;
    if (off && off.reason === 'shops') return { k: Math.max(L().K_MIN, Math.min(off.have, mine.k - 1)) };
    const tip = off ? null : A.visit.advice(state, mine.id);
    if (tip && (tip.kind === 'over' || tip.kind === 'none')) return null;
    if (tip && tip.kind !== 'keep') return { m: tip.n };
    if (mine.m <= L().M_MIN) return null;
    return { m: off && off.reason === 'pledges' ? Math.max(L().M_MIN, Math.min(off.have, mine.m - 1)) : mine.m - 1 };
  }

  function choices(state) {
    if (!state || !state.result) return [];
    const c = A.copy.next;
    const mine = mineOf(state);
    const m = L().night(state).mine;
    const won = A.copy.won;
    const low = changed(state);
    const tip = m.open ? A.visit.advice(state, mine.id) : null;
    const up = !!tip && (tip.kind === 'more' || tip.kind === 'over');
    const same = !m.open ? c.sameShut : m.profit === null ? c.samePlain : m.profit >= 0 ? c.sameGain(won(m.profit)) : c.sameLoss(won(-m.profit));
    const off = state.result.off[mine.id];
    const change = few(state) ? c.fewShops(state.shops.length) : !low && off && off.reason === 'shops' ? c.lowestK : up ? (low ? c.raiseM(mine.m, low.m) : c.raiseNone) : !low ? (tip && tip.kind === 'none' ? c.noneCame : c.lowerNone)
      : low.k !== undefined ? c.lowerK(mine.k, low.k) : tip && tip.kind === 'less' ? c.lowerFit(mine.m, low.m) : c.lowerM(mine.m, low.m);
    return [{ id: 'same', title: c.same, text: same }, { id: 'change', title: up ? c.raise : c.lower, text: change, off: !low }, { id: 'rest', title: c.rest, text: c.restText }];
  }

  // 고른 대로 새 저녁을 만든다. 업종, 직원, 금액, 조건은 이어 가고 예약은 비운다
  function next(state, id) {
    if (id === 'rest') return L().create();
    const mine = mineOf(state);
    const low = id === 'change' ? changed(state) : null;
    const terms = Object.assign({ k: mine.k, m: mine.m }, low);
    let s = L().setPhase(L().create(state.place), 'condition');
    s = L().setMy(s, Object.assign({}, state.my, { own: state.my.own }));
    if (state.my.own || state.my.trade === 'goods') s = L().setMy(s, { ticket: state.my.ticket, costRate: state.my.costRate });
    s = L().setCondition(s, terms);
    // 조언대로 바꿨으면 16시 화면의 추천도 같은 비율로 센다. 조언이 '그대로'인데 낮춘 밤은 처음 가정(30%)을 그대로 보인다
    const tip = id === 'change' ? A.visit.advice(state, mine.id) : null;
    if (tip && tip.came && tip.kind !== 'keep') s = L().setLast(s, { promised: L().count(state, mine.id), came: tip.came });
    return id === 'same' ? L().setPhase(s, 'pledge') : s;
  }

  A.decide = { choices, next, changed };
  if (typeof module !== 'undefined') module.exports = A.decide;
})(globalThis.Alley = globalThis.Alley || {});
