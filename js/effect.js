// 내 예약 한 건이 한 일. 결과 화면의 한 줄과, 같은 예약 수에서 내 예약만 다른 가게로 옮긴 밤을 보인다.
// 수는 모두 A.alley의 같은 규칙으로 다시 센다. 미리 적어 둔 수는 없다.
(function (A) {
  const T = () => A.copy;

  // 결과 제목 아래의 한 줄. 내 예약이 없으면 빈 글
  function line(st, visitor) {
    const e = A.alley.effect(st, visitor);
    const r = T().result;
    if (!e) return '';
    return e.from === e.to ? r.effectSame(e.to) : r.effect(e.from, e.to);
  }

  // 다른 가게에 예약한 밤의 한 문장: 예약 수는 같은데 왜 다른지
  function why(st) {
    const o = T().other;
    const total = Object.values(A.alley.counts(st)).reduce((a, b) => a + b, 0);
    if (st.result.lit) return o.lit(total);
    const near = A.alley.closest(st);
    const name = (id) => A.alley.label(A.alley.shopOf(st, id));
    return near && near.total ? o.dark(total, near.adds.map((a) => T().result.closestItem(name(a.id), a.n)).join(', ')) : T().result.closestFar;
  }

  function screen(act) {
    const { h, put, flag, head, lightMark } = A.dom;
    const { eyebrow, title } = head(T().result.eyebrow, '');
    const body = h('p', { class: 'lead' });
    const every = h('p', { class: 'effect-every' });
    const open = h('ul', { class: 'open-list', 'aria-label': T().result.openList });
    // 내 예약에 따라 달라지는 두 밤을 나란히: 불 다섯 개와 여는 가게 수
    const side = (cls) => {
      const name = h('p', { class: 'vs-name' });
      const lamps = h('p', { class: 'vs-lamps', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map(() => h('span', { class: 'bulb' })));
      const count = h('p', { class: 'vs-count' });
      return { el: h('li', { class: 'vs-side ' + cls }, name, lamps, count), set(shop, n, raw) {
        put(name, raw ? shop : T().other.pick(shop));
        Array.from(lamps.children).forEach((b, i) => flag(b, 'is-lit', i < n));
        put(count, T().other.open(n));
      } };
    };
    const was = side('is-was');
    const now = side('is-now');
    const versus = h('ul', { class: 'versus', 'aria-label': T().other.versus }, was.el, now.el);
    const differ = h('p', { class: 'fine other-differ' });
    put(differ, T().other.differ);
    const el = h('div', { class: 'screen screen-result screen-other' }, eyebrow, title, versus, body, every, open, differ);
    const label = (st, id) => A.alley.label(A.alley.shopOf(st, id));
    return {
      el, title,
      update(st, view) {
        const O = T().other;
        const more = !!view.other.more;
        flag(el, 'is-more', more);
        put(eyebrow, more ? O.moreEyebrow : T().result.eyebrow);
        differ.hidden = more;
        if (more) {
          // 사장님: 지금 밤과 내 가게에 한 명이 더 예약한 밤을 나란히
          const total = Object.values(A.alley.counts(st)).reduce((a, b) => a + b, 0);
          put(title, O.moreTitle(st.result.open.length));
          put(body, O.moreBody(label(st, view.other.id)));
          was.set(O.total(total - 1), 0, true);
          now.set(O.total(total), st.result.open.length, true);
          every.hidden = true;
          flag(el, 'is-lit', st.result.lit);
          open.hidden = !st.result.lit;
          open.replaceChildren(...st.result.open.map((id) => h('li', {}, lightMark(label(st, id)))));
          return;
        }
        put(title, O.title(label(st, view.other.id), st.result.open.length));
        put(body, why(st));
        const before = Object.assign({}, st, { pledges: Object.assign({}, st.pledges, { [view.visitor]: view.other.from }) });
        was.set(label(st, view.other.from), A.alley.judge(before).open.length);
        now.set(label(st, view.other.id), st.result.open.length);
        put(every, view.other.every ? T().other.every(label(st, view.other.from), view.other.every) : '');
        every.hidden = !view.other.every;
        flag(el, 'is-lit', st.result.lit);
        open.hidden = !st.result.lit;
        open.replaceChildren(...st.result.open.map((id) => h('li', {}, lightMark(label(st, id)))));
      },
      bar(st, view) {
        // 사장님의 한 명 더: 이 밤의 다음 날 보고서가 큰 단추, 지금 밤으로 돌아가기는 둘째
        if (view.other.more) return { main: { text: T().other.moreReport, run: act.moreReport }, side: { text: T().other.moreBack, run: act.back } };
        return { main: { text: T().other.back(label(st, view.other.from)), run: act.back } };
      }
    };
  }

  A.effect = { line, why, screen };
  if (typeof module !== 'undefined') module.exports = A.effect;
})(globalThis.Alley = globalThis.Alley || {});
