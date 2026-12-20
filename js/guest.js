// 손님의 예약 화면. 첫 화면이기도 하다: 범위, 가까운 가게 목록, 아래의 큰 단추 하나.
// QR로 들어온 휴대폰에는 범위와 목록 대신 예약할 가게 하나만 먼저 보인다.
(function (A) {
  const T = () => A.copy;

  const rowsOf = (st, view) => A.alley.recommend(st, view.visitor, view.counts || undefined).map(x => x.mine ? { ...x, k: st.shops.find(s => s.id === x.id).k } : x);
  // 찾는 말이 있으면 맞는 가게만, 후기가 많고 별점이 높은 순서로(A.search.rank). 없으면 null
  const wordOf = (view) => (A.search && view && view.canPlace ? A.search.clean(view.word) : '');
  const found = (rows, view) => (wordOf(view) ? A.search.rank(A.search.entries(rows), wordOf(view)) : null);
  // 큰 단추가 예약하는 단추일 때 그 바로 아래의 한 줄: 무료예요. 못 가면 20시 30분 전에 취소해 주세요. (FACTS_ADD A16)
  // ui.js가 bar의 note를 큰 단추 아래(.bar-note)에 그린다
  const freeNote = () => (A.copy.search && A.copy.search.free) || '';

  // 큰 단추가 가리킬 가게: 내가 예약한 가게, 아니면 내 예약으로 켜지는 가게, 아니면 가장 가까운 가게.
  // 찾는 말이 있으면 맞는 가게 가운데 내 예약으로 켜지는 가게를 먼저 본다. 그런 가게가 없으면 아래 줄의 말(카페 A에 1명만 더…)과
  // 어긋나지 않게 찾기 전과 같은 가게를 가리킨다
  function pick(st, view) {
    const all = rowsOf(st, view);
    const hit = found(all, view) || [];
    return all.find((d) => d.mine) || hit.find((d) => d.helps > 0) || all.find((d) => d.helps > 0) || all[0] || null;
  }

  // ---------- 목록의 한 줄 ----------
  function row(d, act) {
    const { h, put, setText, show, flag, icon, bar, stateText, lightMark, arm, blocked } = A.dom;
    const g = T().guest;
    const dist = h('span', { class: 'row-dist' });
    const count = h('span', { class: 'row-count num' });
    const word = h('span', { class: 'row-miss' });
    const going = lightMark(g.going);
    const meter = bar();
    // 찾는 말이 있을 때만: 후기 n개 · 별점 x.x (가상)
    const review = h('p', { class: 'row-review num', hidden: true });
    // 찾는 말이 있을 때만: 그 가게의 태그 (많아야 셋, 맞은 태그가 앞. FACTS_RULES A15)
    const tags = A.search && A.search.tagRow ? A.search.tagRow() : null;
    const btn = h('button', { type: 'button', class: 'btn btn-row' });
    let run = null;
    // 누른 뒤 위의 줄이 줄거나 늘어도 이 단추가 손가락 아래에 남도록 목록을 맞춘다
    btn.addEventListener('click', (e) => {
      if (!run || blocked(btn, e)) return;
      const box = btn.closest('.panel-scroll');
      const y = btn.getBoundingClientRect().top;
      run();
      // 맨 위를 보고 있었으면 그대로 둔다. 예약했다는 제목이 잘리면 안 된다
      if (box && box.scrollTop > 0 && document.contains(btn)) box.scrollTop += btn.getBoundingClientRect().top - y;
      // 위의 제목과 한 줄이 바뀌어 판의 맨 위에 반 줄이 잘려 남으면 깨끗한 자리로 옮긴다 (휴대폰만)
      if (box && box.scrollTop > 0 && A.search && A.search.settle) A.search.settle(box, btn);
    });
    const el = h('li', { class: 'row', 'data-shop': d.id },
      h('span', { class: 'row-icon' }, icon(d.trade, d.id)),
      h('div', { class: 'row-main' },
        h('p', { class: 'row-head' }, h('span', { class: 'row-name', text: d.label }), dist),
        review,
        tags ? tags.el : null,
        meter.el,
        h('p', { class: 'row-meter' }, count, word, going)),
      btn);
    return {
      id: d.id, el,
      main: el.querySelector('.row-main'),
      fill(x, anyMine, off, term) {
        const rated = A.search && Number.isFinite(x.reviews) && Number.isFinite(x.rating);
        if (rated) setText(review, A.search.reviewLine(x));
        show(review, rated);
        if (tags) tags.set(x, rated ? term : '');
        if (A.way && A.way.row) A.way.row(dist, x); else setText(dist, x.distance === null ? '' : g.distance(x.distance, x.minutes));
        // 목록의 줄은 '예약 9/10명' (FACTS_RULES A9). 지도의 이름표는 짧은 9/10명 그대로다
        setText(count, g.count(x.count, x.m, true));
        put(word, x.helps > 0 ? g.lights(x.helps) : stateText(x.count, x.m, x.short, x.ready));
        show(word, !x.mine);
        show(going, x.mine);
        meter.set(x.count, x.m);
        flag(el, 'is-mine', x.mine);
        const kind = x.mine ? 'cancel' : anyMine ? 'move' : 'go';
        setText(btn, g[kind]);
        btn.setAttribute('aria-label', g[kind] + ', ' + x.label);
        // 연결이 끊긴 동안에는 눌러도 가게에 닿지 않는다. 단추를 흐리게 두고 받지 않는다
        if (off) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled');
        flag(btn, 'btn-soft', kind !== 'cancel');
        flag(btn, 'btn-quiet', kind === 'cancel');
        arm(btn, kind);
        run = off ? null : kind === 'cancel' ? act.cancel : () => act.pledge(x.id);
        if (A.noshow && A.noshow.row) A.noshow.row(el, x);
        // 예시 광고(A.ad): 그 가게의 줄만 조금 더 크게. 순서와 가게 수는 그대로다
        if (A.ad && A.ad.row) A.ad.row(el, x);
      }
    };
  }

  // 방에 들어온 휴대폰이 아직 예약할 수 없을 때의 카드
  function waitCard(act) {
    const { h, put, show, arm, blocked, roomReady, roomLineText } = A.dom;
    const R = T().room;
    const title = h('h1', { class: 'title', tabindex: '-1', text: R.waitTitle });
    const text = h('p', { class: 'wait-text', role: 'status' });
    const alone = h('button', { type: 'button', class: 'btn btn-soft' }, R.alone);
    alone.addEventListener('click', (e) => { if (!blocked(alone, e)) act.alone(); });
    const el = h('section', { class: 'wait-card', hidden: true }, title, text, alone);
    return {
      el, title,
      set(room) {
        const gone = room.status === 'gone';
        put(title, gone ? R.gone : R.waitTitle);
        put(text, gone ? R.goneBody : !roomReady(room) ? (roomLineText(room) || R.connecting) : R.early);
        show(alone, gone);
        arm(alone, room.status || '');
      }
    };
  }

  function screen(act) {
    const { h, ht, put, show, head, fold, roomOf, roomWaiting, roomNews, meterOf } = A.dom;
    const g = T().guest;
    const R = T().room;
    const C = T().place;
    const { eyebrow, title } = head(R.joined, g.title);
    const sub = h('p', { class: 'sub', role: 'status' });
    const reason = A.about.reason(act);
    const range = A.range.control(act);
    const one = A.together.ask();
    const list = h('ul', { class: 'rows', 'aria-label': g.list });
    const roomNote = ht('p', { class: 'fine room-note' }, R.note);
    const wait = waitCard(act);
    const folds = h('div', { class: 'folds' }, A.about.how(act), A.about.night(act),
      fold(g.rulesTitle, [g.rules, g.privacy, C.privacy].map((x) => ht('p', { class: 'fine' }, x))));
    // 그래프는 혼자 하는 손님만 본다. 방이나 사장님의 저녁을 떠나지 않게 한다
    const graph = folds.querySelector('.night-fold .btn');
    // 찾기(A.search): 찾는 칸과 추천하는 말, 결과 위의 한 줄, 순서 설명, 친구에게 알리기. 파일이 없으면 오늘 화면 그대로다
    const S = A.search || null;
    const find = S ? S.field(act) : null;
    const order = S ? S.head() : null;
    const share = S ? S.shareButton() : null;
    const el = h('div', { class: 'screen screen-guest' });
    // 휴대폰의 아래 판이 처음 보일 때 제목, 찾는 칸, 첫 가게의 단추가 함께 보이도록, 좁은 화면에서는 범위와 실제 기록을 목록 아래에 둔다.
    // 화면에 보이는 순서와 Tab 순서가 같도록 css가 아니라 요소의 순서를 바꾼다
    const narrow = window.matchMedia ? window.matchMedia('(max-width: 599.98px)') : null;
    const parts = (x) => x.filter(Boolean);
    function arrange() {
      const s = find ? [find.el, order.el] : [];
      const after = order ? [order.rule] : [];
      const seq = narrow && narrow.matches
        ? parts([eyebrow, title, sub, ...s, one.el, list, ...after, roomNote, range.el, reason, folds, wait.el])
        : parts([eyebrow, title, sub, reason, range.el, one.el, ...s, list, ...after, roomNote, folds, wait.el]);
      const same = seq.length === el.children.length && seq.every((x, i) => el.children[i] === x);
      if (!same) el.replaceChildren(...seq);
    }
    arrange();
    if (narrow) {
      const re = () => arrange();
      if (narrow.addEventListener) narrow.addEventListener('change', re); else if (narrow.addListener) narrow.addListener(re);
    }
    const rows = new Map();
    let moving = null;
    const bounds = A.place.bounds(A.maps && A.maps.seongsu);
    let waiting = false;
    // 지난번 그릴 때의 내 예약 (처음에는 null)
    let lastMine = null;

    // mineAnywhere: 내 예약이 있는지는 찾기로 걸러진 줄이 아니라 범위 안의 모든 가게로 본다.
    // 내 가게가 걸러져 안 보여도 다른 가게의 단추는 '여기로 바꾸기'다
    function fillList(data, off, mineAnywhere, word) {
      const anyMine = mineAnywhere === undefined ? data.some((d) => d.mine) : !!mineAnywhere;
      // 단추의 글이 길어져도 막대의 길이는 줄마다 같게 한다
      if (moving !== anyMine) { moving = anyMine; A.dom.flag(list, 'is-moving', anyMine); }
      const ids = data.map((d) => d.id);
      rows.forEach((r, id) => { if (ids.indexOf(id) < 0) { r.el.remove(); rows.delete(id); } });
      data.forEach((d, i) => {
        if (!rows.has(d.id)) rows.set(d.id, row(d, act));
        const r = rows.get(d.id);
        r.fill(d, anyMine, off, word);
        if (list.children[i] !== r.el) list.insertBefore(r.el, list.children[i] || null);
      });
    }
    // 친구에게 알리기: 화면에 하나. 그 가게의 줄 안에 둔다
    function fillShare(st, view, data, word) {
      if (!share) return;
      const t = view.counts ? null : S.shareTarget(st, data, word);
      share.set(t);
      const r = t ? rows.get(t.id) : null;
      if (r && share.el.parentNode !== r.main) r.main.appendChild(share.el);
      if (!r && share.el.parentNode) share.el.remove();
    }
    function line(st, view, mine) {
      if (view.locating) return C.locating + ' ' + C.privacy;
      if (view.why) return view.why + (view.why === C.found ? ' ' + C.privacy : '');
      if (view.canPlace && st.shops.length < A.alley.MIN_OPEN) return C.few(st.shops.length);
      if (mine) return g.free;
      // 첫 화면: 여는 조건을 가장 가까운 가게 하나로 보인다
      const first = st.shops[0];
      return view.canPlace ? g.rule(A.alley.label(first), first.m, first.k) : '';
    }

    return {
      el,
      get title() { return waiting ? wait.title : title; },
      update(st, view) {
        const room = roomOf(view);
        const phone = room.mode === 'guest';
        waiting = roomWaiting(room);
        show(wait.el, waiting);
        [title, folds].forEach((x) => show(x, !waiting));
        if (reason) show(reason, false);
        show(eyebrow, phone && !waiting);
        show(roomNote, phone && !waiting);
        show(range.el, !!view.canPlace);
        if (graph) show(graph, !!view.canPlace);
        const word = wordOf(view);
        if (find) {
          show(find.el, !!view.canPlace && !waiting);
          find.set(view.canPlace ? word : '');
        }
        if (waiting) {
          [sub, list, one.el].forEach((x) => show(x, false));
          // 목록이 숨으면 그 위의 거리 앞말도 함께 숨는다
          if (A.way && A.way.leadShow) A.way.leadShow(list);
          if (order) { show(order.el, false); show(order.rule, false); }
          if (share) share.set(null);
          wait.set(room);
          return;
        }
        const mine = st.pledges[view.visitor];
        const single = phone && !mine;
        put(title, mine ? g.promised(A.alley.label(A.alley.shopOf(st, mine))) : phone ? g.ask : g.title);
        const said = line(st, view, mine);
        put(sub, said);
        A.dom.flag(sub, 'is-rule', !!view.canPlace && !mine && !view.why && !view.locating);
        show(sub, !!said);
        if (reason) show(reason, !!view.canPlace && !view.locating && !view.why && !mine && st.shops.length >= A.alley.MIN_OPEN);
        range.set(st.place.r, view.step, A.place.maxRadius(bounds));
        const all = rowsOf(st, view);
        const hit = found(all, view);
        const data = hit || all;
        if (order) order.set(word, data.length);
        show(list, !single && data.length > 0);
        if (A.way && A.way.lead) A.way.lead(list, st, view);
        // 가게 하나의 칸은 거리 앞말(A.way.lead)이 지금 상태를 받은 뒤에 채운다: 거리 글이 목록의 줄과 같다
        one.set(single ? pick(st, view) : null);
        fillList(data, phone && room.status !== 'open', all.some((d) => d.mine), hit ? word : '');
        fillShare(st, view, data, word);
        // 아래의 큰 단추로 예약하거나 취소해도 제목과 한 줄이 바뀐다. 판이 반 줄 잘린 자리에 멈추지 않게 한 번 맞춘다
        const now = mine || '';
        if (lastMine !== null && now !== lastMine && S && S.settle) {
          const keep = list.querySelector('.row.is-mine > .btn-row') || list.querySelector('.row > .btn-row');
          const box = el.closest('.panel-scroll');
          const run = () => { if (box) S.settle(box, keep); };
          if (window.requestAnimationFrame) window.requestAnimationFrame(run); else run();
        }
        lastMine = now;
      },
      bar(st, view) {
        if (waiting) return {};
        const room = roomOf(view);
        const mine = st.pledges[view.visitor];
        const best = pick(st, view);
        if (room.mode === 'guest') {
          const news = roomNews(room);
          if (news) return { wait: news, alert: true };
          return mine ? { status: meterOf(st, view), wait: R.waiting } : { main: A.together.goButton(best, act), note: freeNote() };
        }
        if (view.ask) {
          const text = mine ? C.ask(A.alley.label(A.alley.shopOf(st, mine))) : C.askPhones(Object.keys(st.pledges).length);
          return { status: { text }, main: { text: C.move, run: act.move }, side: { text: C.keep, run: act.keep } };
        }
        if (view.canPlace && st.shops.length < A.alley.MIN_OPEN) return { main: { text: C.widen(A.place.DEFAULT.r), run: act.widen } };
        if (mine) return { status: meterOf(st, view), main: { text: g.judge, run: act.judge } };
        return { status: meterOf(st, view), main: A.together.goButton(best, act), note: freeNote() };
      }
    };
  }

  // 후기를 물어도 되는 때 (FACTS_RULES A12): 손님이 내 가게가 연 밤에 '가게에 왔어요'를 누른 뒤.
  // 사장님 화면, 방의 노트북(여럿이 함께), 방에 들어온 휴대폰, 다른 가게에 예약했다면? 을 보는 동안에는 묻지 않는다
  function canReview(st, view) {
    const v = view || {};
    const room = v.room || {};
    if (!st || st.phase !== 'result' || st.role !== 'guest' || v.owner || v.together || v.other || room.mode === 'guest') return false;
    const j = st.result;
    return !!(j && j.lit && st.visit && st.visit.step === 'here' && j.open.indexOf(st.visit.id) >= 0);
  }

  A.guest = { pick, screen, canReview };
  if (typeof module !== 'undefined') module.exports = A.guest;
})(globalThis.Alley = globalThis.Alley || {});
