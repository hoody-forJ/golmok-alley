// 결과가 나온 뒤: 나선 사람과 온 사람. 실제로 간 것이 아니라 화면에서 해 보는 예시다.
// 온 사람 수로 다음 밤에 걸 예약 수를 다시 계산한다. 계산은 조건 화면과 같은 식이다.
(function (A) {
  const L = () => A.alley;
  const S = () => A.suggest;

  // 이 가게의 인건비를 계산할 입력. 내 가게는 넣은 값, 다른 가게는 업종의 평균이다
  const inputOf = (state, shop) => (shop.mine ? state.my : { trade: shop.trade, big: false, stayer: 'owner' });

  // 예약 n명 중 came명이 왔을 때 다음에 걸 예약 수. 아무도 안 왔거나 금액을 모르면 null
  function next(state, id) {
    const shop = L().shopOf(state, id);
    const r = row(state, id);
    const c = shop ? S().calc(inputOf(state, shop)) : null;
    if (!c || !c.ready || !r.came) return null;
    return Math.ceil((c.needMax * r.promised) / r.came);
  }

  // 보고서의 조언. 글(report.js)과 다음 밤의 선택(decide.js)이 같은 판단을 쓴다
  // keep: 그대로, less: 덜 걸어도 된다, more: 더 걸어야 한다, over: 걸 수 있는 수를 넘는다, none: 아무도 안 왔다
  function advice(state, id) {
    const shop = L().shopOf(state, id);
    const c = shop ? S().calc(inputOf(state, shop)) : null;
    const r = row(state, id);
    if (!c || !c.ready || !r.open) return null;
    const n = next(state, id);
    const kind = n === null ? 'none' : n > S().MAX_PLEDGES ? 'over' : n === shop.m ? 'keep' : n < shop.m ? 'less' : 'more';
    return { kind, n, came: r.came, need: c.needMax, m: shop.m };
  }

  // 한 가게의 예약한 사람, 나선 사람, 온 사람. 나섰지만 아직 오지 않은 나도 나선 사람에 넣는다
  function row(state, id) {
    const open = !!state.result && state.result.open.indexOf(id) >= 0;
    const promised = L().count(state, id);
    const came = open ? L().arrived(state, id) : 0;
    const onWay = open && !!state.visit && state.visit.id === id && state.visit.step === 'left' ? 1 : 0;
    return { open, promised, left: Math.min(promised, came + onWay), came };
  }

  // 구청이나 상인회가 볼 골목 전체: 문 연 가게, 인건비를 채운 가게, 예약과 온 사람
  function town(state) {
    const open = state.result ? state.result.open : [];
    const out = { lit: open.length > 0, open: open.length, known: 0, covered: 0, unknown: 0, promised: 0, came: 0, rate: null };
    open.forEach((id) => {
      const shop = L().shopOf(state, id);
      const r = row(state, id);
      const c = S().calc(inputOf(state, shop));
      out.promised += r.promised;
      out.came += r.came;
      if (!c.ready) out.unknown += 1;
      else {
        out.known += 1;
        if (r.came * c.left >= c.wageMax) out.covered += 1;
      }
    });
    if (out.promised) out.rate = Math.round((out.came * 100) / out.promised);
    return out;
  }

  // 보고서에서 한 번에 바꿔 보는 온 손님 수: 예약의 20%, 가정한 30%, 시범 목표 50%.
  // 사람은 쪼갤 수 없어서 기본값(arrived)과 같은 반올림으로 센다. 같은 수가 되면 한 칸으로 합치고 이름표를 함께 단다
  // 가정한 비율은 조건 화면의 제안과 같은 값(S().VISIT_PCT)을 쓴다
  // 예약이 5명보다 적으면 반올림한 수가 비율과 너무 멀어서(1명 중 1명이 '시범 목표' 50%가 된다) 칸을 보이지 않는다. −, + 는 그대로 쓴다
  // 두 비율이 한 칸으로 합쳐지면 그 수는 어느 한쪽의 비율이 아니어서 이름표를 달지 않는다
  const GOAL_PCT = 50;
  const SHARE_MIN = 5;
  function shares(promised) {
    const out = [];
    if (!(promised >= SHARE_MIN)) return out;
    [[20, null], [S().VISIT_PCT, 'guess'], [GOAL_PCT, 'goal']].forEach(([pct, tag]) => {
      const n = Math.round((promised * pct) / 100);
      const same = out.find((x) => x.n === n);
      if (same) { same.tags = []; return; }
      out.push({ pct, n, tags: tag ? [tag] : [] });
    });
    return out;
  }

  A.visit = { row, next, advice, town, shares };
  if (typeof module !== 'undefined') module.exports = A.visit;
})(globalThis.Alley = globalThis.Alley || {});
