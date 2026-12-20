// '휴대폰으로 같이 해 보기' 화면과 발표 때 방 전체가 보는 큰 QR 판.
// QR 방은 늘 밤의 바탕이다: 종이 네모 위의 QR, 따로 선 두 숫자(휴대폰 n대, 예약 n건), 한 줄의 안내.
// 3초 안에 이어지지 않으면 그렇다고 한 줄로 말하고, 같은 자리에서 혼자 이어 한다. 이어지지 않았는데 이어진 것처럼 보이지 않는다.
(function (A) {
  // open: 휴대폰이 들어올 수 있다, wait: 아직 잇는 중, alone: 이어지지 않아 혼자 한다
  function link(room) {
    const r = room || {};
    if (r.mode === 'host' && r.status === 'open' && r.svg) return 'open';
    return r.mode === 'host' && !r.late ? 'wait' : 'alone';
  }

  // 숫자 하나와 그 아래의 이름. 단위는 숫자보다 한 단계 작다. 읽을 때는 '휴대폰 3대'로 읽힌다
  function stat(label, unit) {
    const { h, setText } = A.dom;
    const n = h('span', { class: 'room-n', text: '0' });
    const el = h('div', { class: 'room-stat' },
      h('dt', { class: 'room-label', text: label }),
      h('dd', { class: 'room-num num' }, n, h('span', { class: 'room-unit', text: unit })));
    return { el, set(x) { setText(n, A.copy.num(Number.isInteger(x) && x > 0 ? x : 0)); } };
  }
  function counts() {
    const c = A.copy.together;
    const phones = stat(c.people, c.peopleUnit);
    const pledges = stat(c.pledges, c.pledgesUnit);
    const el = A.dom.h('dl', { class: 'room-stats', 'aria-live': 'polite' }, phones.el, pledges.el);
    return { el, set(room) { phones.set(room.people); pledges.set(room.phones); } };
  }

  // 예약할 가게 하나: 이름, 거리, 모인 수. 방에 들어온 휴대폰과 혼자 하는 화면이 함께 쓴다. 단추는 아래 줄에 있다
  function ask() {
    const { h, put, setText, show, bar, stateText } = A.dom;
    const g = A.copy.guest;
    const name = h('span', { class: 'row-name' });
    const dist = h('span', { class: 'row-dist' });
    const count = h('span', { class: 'row-count num' });
    const word = h('span', { class: 'row-miss' });
    const meter = bar();
    const el = h('section', { class: 'ask-shop' }, h('p', { class: 'row-head' }, name, dist), meter.el, h('p', { class: 'row-meter' }, count, word));
    return {
      el,
      set(d) {
        show(el, !!d);
        if (!d) return;
        setText(name, d.label);
        // 목록의 줄과 같은 거리 글: [화살표] 서쪽 30m · 걸어서 약 1분 (FACTS_ADD A19)
        if (A.way && A.way.row) A.way.row(dist, d); else setText(dist, d.distance === null ? '' : g.distance(d.distance, d.minutes));
        // 손님 목록의 줄과 같은 글: 예약 9/10명 (FACTS_RULES A9)
        setText(count, g.count(d.count, d.m, true));
        put(word, d.mine ? g.going : d.helps > 0 ? g.lights(d.helps) : stateText(d.count, d.m, d.short, d.ready));
        meter.set(d.count, d.m);
      }
    };
  }
  const goButton = (d, act) => ({ text: A.copy.guest.goTo(d.label), go: true, run: () => act.pledge(d.id) });

  function screen(act, tools) {
    const { h, put, show, head, svg, flag } = A.dom;
    const c = A.copy.together;
    const title = head('', c.title).title;
    const line = h('p', { class: 'sub room-how', role: 'status' });
    const img = h('div', { class: 'room-qr' });
    const nums = counts();
    const qrBig = h('button', { type: 'button', class: 'btn btn-soft room-big', on: { click: () => tools.openBoard(qrBig) } }, A.copy.shop.qrBig);
    const live = h('div', { class: 'room-live' }, img, h('div', { class: 'room-side' }, nums.el, qrBig));
    const one = ask();
    const el = h('div', { class: 'screen screen-together on-night' }, title, line, live, one.el, h('p', { class: 'fine room-fine', text: A.copy.room.note }));
    let shown = '';
    let pick = null;
    return {
      el, title, qrBig,
      update(st, view) {
        const room = view.room || {};
        const now = link(room);
        pick = tools.first(st, view);
        put(title, now === 'alone' ? (pick && pick.mine ? A.copy.guest.promised(pick.label) : A.copy.guest.ask) : c.title);
        put(line, room.mode === 'host' && room.status === 'lost' && room.svg ? A.copy.room.lost : now === 'open' ? c.how : now === 'wait' ? c.wait : c.alone);
        // 연결이 끊긴 동안에도 QR은 자리를 지키지만 흐려서 지금은 찍어도 들어올 수 없다는 것을 보인다
        const lost = room.mode === 'host' && room.status === 'lost' && !!room.svg;
        flag(el, 'is-lost', lost);
        show(live, now === 'open' || lost);
        one.set(now === 'alone' ? pick : null);
        if (!(now === 'open' || lost)) return;
        if (shown !== room.svg) { shown = room.svg; img.replaceChildren(svg(room.svg)); }
        nums.set(room);
      },
      bar(st, view) {
        const now = link(view.room);
        const status = tools.meter(st, view);
        if (now === 'wait') return { status };
        const any = !!st.pledges[view.visitor] || (view.room.phones || 0) > 0;
        if (any) return { status, main: { text: A.copy.guest.judge, run: act.judge } };
        if (now === 'alone' && pick) return { status, main: goButton(pick, act) };
        // 아무도 안 들어왔으면 이 휴대폰 하나로 이어 할 길을 준다
        if (now === 'open' && !view.room.people) return { status, side: { text: A.copy.together.solo, run: act.restart, quiet: true } };
        return { status, side: { text: A.copy.guest.judgeAlone, run: act.judge, quiet: true } };
      }
    };
  }

  // 작은 표지: 위에서 본 ㄱ자 골목과 등 하나 (48 격자, 획 6, 두 팔 30, 등은 안쪽 모서리에서 반 칸)
  const MARK = '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M9 9H39V39H33V15H9Z" fill="currentColor"/><circle cx="27" cy="21" r="3" class="room-lamp"/></svg>';

  // ---------- 큰 QR 판 ----------
  // ui.js가 부른다. ctx: { root(): .app, last(): [state, view], fallback(): 닫은 뒤 포커스를 둘 단추, guard: ms, now(): ms }
  // 겉(api)은 ui.js의 판과 같다: el, isOpen, open(from), close(restore), update(state, view)
  function board(ctx) {
    const { h, put, show, flag, svg, nid } = A.dom;
    const c = A.copy.together;
    const s = A.copy.shop;
    const now = () => (typeof ctx.now === 'function' ? ctx.now() : Date.now());
    const titleId = nid('board');
    const title = h('h2', { class: 'board-title', id: titleId, tabindex: '-1', text: c.title });
    const body = h('p', { class: 'board-body', role: 'status' });
    const close = h('button', { type: 'button', class: 'btn-text board-close' }, A.copy.header.close);
    const print = h('button', { type: 'button', class: 'btn-text board-print', on: { click: () => window.print() } }, s.print);
    const img = h('div', { class: 'board-card' });
    const nums = counts();
    // 식당에 둘 안내지. 화면에는 없고 인쇄할 때만 이것만 나온다
    const P = s.poster;
    const sheet = h('div', { class: 'poster-qr' });
    const mark = h('span', { class: 'poster-sign' });
    mark.innerHTML = MARK;
    const poster = h('div', { class: 'poster', 'aria-hidden': 'true' },
      h('p', { class: 'poster-mark' }, mark, A.brand ? A.brand.name : ''),
      h('p', { class: 'poster-title', text: P.title }), h('p', { class: 'poster-body', text: P.body }), sheet,
      h('ol', { class: 'poster-steps' }, P.steps.map((x) => h('li', { text: x }))),
      h('p', { class: 'poster-free', text: P.free }), h('p', { class: 'poster-note', text: P.note }));
    const el = h('section', { class: 'board on-night', 'aria-labelledby': titleId, hidden: true },
      h('div', { class: 'board-head' }, h('div', { class: 'board-words' }, title, body), h('div', { class: 'board-tools' }, print, close)),
      h('div', { class: 'board-qr' }, img),
      nums.el, poster);
    let back = null;
    let svgKey = '';
    let openAt = -1e9;
    const root = () => (typeof ctx.root === 'function' ? ctx.root() : null);
    const api = {
      el,
      isOpen: () => !el.hidden,
      open(from) {
        back = from || null;
        el.hidden = false;
        openAt = now();
        if (root()) root().setAttribute('data-board', 'open');
        const last = typeof ctx.last === 'function' ? ctx.last() : null;
        if (last && last[0]) api.update(last[0], last[1]);
        title.focus({ preventScroll: true });
      },
      close(restore) {
        if (el.hidden) return;
        el.hidden = true;
        if (root()) root().removeAttribute('data-board');
        const to = back;
        back = null;
        const alt = typeof ctx.fallback === 'function' ? ctx.fallback() : null;
        if (restore && to && document.contains(to)) to.focus({ preventScroll: true });
        else if (restore && alt) alt.focus({ preventScroll: true });
      },
      update(st, view) {
        if (el.hidden) return;
        const room = A.dom.roomOf(view);
        if (room.svg && room.svg !== svgKey) {
          svgKey = room.svg;
          img.replaceChildren(svg(room.svg));
          sheet.replaceChildren(svg(room.svg));
        }
        nums.set(room);
        // 연결이 끊긴 동안: QR을 흐리게 두고 그 까닭을 한 줄로 말한다. 새 말은 없다
        const lost = room.status === 'lost';
        flag(el, 'is-lost', lost);
        put(body, lost ? A.copy.room.lost : '');
        show(body, lost);
      }
    };
    close.addEventListener('click', (e) => { if (e.detail && now() - openAt < (ctx.guard || 0)) return; api.close(true); });
    return api;
  }

  A.together = { link, ask, goButton, screen, board, counts, MARK };
  if (typeof module !== 'undefined') module.exports = A.together;
})(globalThis.Alley = globalThis.Alley || {});
