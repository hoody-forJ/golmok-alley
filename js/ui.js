// 머리줄, 시간표, 화면별 패널, 아래 버튼 줄, 가게 카드, 큰 QR 판, 데이터 출처 창을 그린다.
// 상태는 바꾸지 않고 main.js가 준 함수(act)만 부른다. 화면이 같으면 바뀐 곳만 고쳐서 스크롤과 포커스를 지킨다.
(function (A) {
  const T = () => A.copy;
  const L = () => A.alley;
  const S = () => A.suggest;

  // ---------- 작은 DOM 도구 ----------
  let uid = 0;
  const nid = (p) => 'ui-' + p + '-' + (uid += 1);
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function add(el, kids) {
    kids.forEach((k) => {
      if (k === null || k === undefined || k === false) return;
      if (Array.isArray(k)) add(el, k);
      else el.appendChild(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k);
    });
    return el;
  }

  // 글은 언제나 textContent로 넣는다
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach((k) => {
        const v = props[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'on') Object.keys(v).forEach((e) => el.addEventListener(e, v[e]));
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    return add(el, kids);
  }

  function sv(tag, attrs, ...kids) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach((k) => el.setAttribute(k, String(attrs[k])));
    kids.forEach((k) => el.appendChild(k));
    return el;
  }

  function setText(el, t) {
    const v = t === null || t === undefined ? '' : String(t);
    if (el.textContent !== v) el.textContent = v;
  }

  // 문장과 제목: 'N시 N분', 'N%로', '낱말(괄호', '커피·음료' 묶음은 줄을 바꾸지 않는 칸에 넣는다. 글자는 그대로라 찾기도 된다
  const KEEP = /\d+시 \d+분\S*|[가-힣]+·[가-힣]+|[\d.]+%[가-힣]\S*|[^\s(]+\([^\s)]*\)?\S*/g;
  function put(el, t) {
    const v = t === null || t === undefined ? '' : String(t);
    if (el.__put === v && el.textContent === v) return;
    el.__put = v;
    const kids = [];
    let at = 0;
    KEEP.lastIndex = 0;
    let m = KEEP.exec(v);
    while (m) {
      if (m.index > at) kids.push(document.createTextNode(v.slice(at, m.index)));
      kids.push(h('span', { class: 'keep', text: m[0] }));
      at = m.index + m[0].length;
      m = KEEP.exec(v);
    }
    if (!kids.length) { el.textContent = v; return; }
    if (at < v.length) kids.push(document.createTextNode(v.slice(at)));
    el.replaceChildren(...kids);
  }
  const ht = (tag, props, t) => { const el = h(tag, props); put(el, t); return el; };

  function setAttr(el, name, v) {
    if (v === null || v === undefined || v === false) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
      return;
    }
    const s = v === true ? '' : String(v);
    if (el.getAttribute(name) !== s) el.setAttribute(name, s);
  }
  const show = (el, on) => { if (el.hidden === !!on) el.hidden = !on; };
  const flag = (el, name, on) => { if (el.classList.contains(name) !== !!on) el.classList.toggle(name, !!on); };

  // ---------- 두 번 누름 막기 ----------
  // 단추의 글이나 할 일이 바뀐 뒤, 또는 새 화면이 나온 뒤 600ms 동안은 같은 자리를 누른 포인터를 받지 않는다.
  // 키보드(detail 0)와 다른 단추는 그대로 바로 받는다
  const GUARD_MS = 600;
  // 화면이 바뀐 뒤에는 조금 더 길게, 방금 누른 바로 그 자리만 막는다 (init의 click)
  const SAME_PLACE_MS = 800;
  const SAME_PLACE_PX = 48;
  // 결과를 확인하는 장면이 저절로 끝나 결과가 나온 뒤 아래 단추가 쉬는 시간
  const OPENED_MS = 1000;
  const guards = new WeakMap();
  // 처음 보이는 단추는 바뀐 것으로 세지 않는다. 같은 자리의 단추가 다른 일을 맡게 된 때만 막는다
  function arm(el, key) {
    const g = guards.get(el);
    if (!g) guards.set(el, { key, at: -1e9 });
    else if (g.key !== key) {
      const at = now();
      guards.set(el, { key, at });
      // 막는 동안에는 눌린 모양으로 보여서, 그 사이의 누름이 세지지 않는 것이 보이게 한다
      if (el.setAttribute && typeof setTimeout === 'function') {
        el.setAttribute('data-held', '');
        setTimeout(() => { const n = guards.get(el); if (!n || n.at === at) el.removeAttribute('data-held'); }, GUARD_MS);
      }
    }
  }
  function blocked(el, e) {
    if (!e || !e.detail) return false;
    const g = guards.get(el);
    return !!g && now() - g.at < GUARD_MS;
  }

  // 이 서비스만의 작은 글리프 한 벌: 24 격자, 선 1.5, 둥근 이음. 모서리는 표지(ㄱ)처럼 곧게 꺾고 끝만 둥글다
  // 가게 그림에는 가게 id를 함께 넘긴다(가게마다 제 그림. id가 없으면 업종 그림)
  function icon(kind, id) {
    // fx: 업종 그림은 움직이는 그림(js/fx.js)으로 그린다
    if (A.fx && A.fx.picture && A.fx.KINDS.indexOf(kind) >= 0) return A.fx.picture(kind, 'off', id);
    const paths = {
      minus: 'M6 12h12',
      plus: 'M6 12h12M12 6v12',
      restart: 'M5.5 11.5a6.5 6.5 0 1 1 1.9 5.1M5.5 17.5v-6h6',
      doc: 'M6.5 3.5h7l4 4v13h-11zM13.5 3.5v4h4M9.5 12h5M9.5 15.5h5',
      chevron: 'M9.5 6.5l5.5 5.5-5.5 5.5',
      back: 'M14.5 6.5L9 12l5.5 5.5',
      close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
      // 두 방향 화살표(범위 손잡이)
      both: 'M4 12h16M7.5 8.5L4 12l3.5 3.5M16.5 8.5L20 12l-3.5 3.5',
      find: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM15.5 15.5l4.5 4.5',
      // 위치: 가운데 점과 둘레
      here: 'M12 17.5a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11zM12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M12 12.01v-.02',
      // 역: 전동차 앞모습. 처음 자리로: 네 모서리와 가운데 점
      station: 'M8 4.5h8a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5H8A2.5 2.5 0 0 1 5.5 14V7A2.5 2.5 0 0 1 8 4.5zM5.5 10.5h13M9 13.5v.01M15 13.5v.01M8.5 16.5l-2 3M15.5 16.5l2 3',
      frame: 'M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15M12 12.01v-.02',
      // 업종: 잔, 조각 케이크, 가방, 그릇
      cafe: 'M4.5 9h11v4.5a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5zM15.5 10.5h1.25a2.25 2.25 0 0 1 0 4.5H15.3M8.5 4.5v2M11.5 4.5v2M4.5 20.5h11',
      dessert: 'M3.5 12.5L18 6.5a2.5 2.5 0 0 1 2.5 2.5v10H3.5zM3.5 12.5h17M3.5 15.5h17',
      goods: 'M5 8.5h14l1 12H4zM9 11V7a3 3 0 0 1 6 0v4',
      food: 'M3.5 11.5h17a8.5 8.5 0 0 1-5.5 7.95V20.5H9v-1.05A8.5 8.5 0 0 1 3.5 11.5zM9.5 8.5l2-5M13 8.5l3.5-4.5'
    };
    return sv('svg', { class: 'icon', viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': 'true', focusable: 'false' },
      sv('path', { d: paths[kind], fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  }

  // 표지: 위에서 본 ㄱ자 골목과 등 하나. 48 격자, 굵기 1u = 6, 두 팔 5u, 등은 지름 1u로 안쪽 모서리에서 1/2u.
  // 24px보다 작게 쓰면 등이 뭉개지므로 lamp=false로 등 없이 그린다
  function logoMark(lamp) {
    const kids = [sv('path', { class: 'mark-alley', d: 'M9 9h30v30h-6V15H9z' })];
    if (lamp !== false) kids.push(sv('circle', { class: 'mark-lamp', cx: 27, cy: 21, r: 3 }));
    return sv('svg', { class: 'mark', viewBox: '9 9 30 30', 'aria-hidden': 'true', focusable: 'false' }, ...kids);
  }

  const tag = (t, kind) => h('span', { class: 'tag' + (kind ? ' tag-' + kind : ''), text: t });
  const bulb = () => h('span', { class: 'bulb', 'aria-hidden': 'true' });
  const lightMark = (t) => h('span', { class: 'mark-light' }, bulb(), h('span', { text: t }));

  function labelOf(state, id) {
    const shop = L().shopOf(state, id);
    return shop ? L().label(shop) : '';
  }
  const mineOf = (state) => state.shops.find((s) => s.mine);

  // ---------- 그림과 같은 수 ----------
  // 손님이 모이는 동안(view.counts)에는 그림에 간 수를 그대로 쓴다. 패널과 그림이 다르게 말하지 않게
  function countOf(st, view, id) {
    const c = view && view.counts;
    if (c && typeof c[id] === 'number') return c[id];
    return L().count(st, id);
  }
  // 예약은 찼는데 이웃이 모자란 가게: {id: 모자란 이웃 수}
  function shortMap(st, view) {
    if (typeof L().neighborsShort !== 'function') return {};
    try { return L().neighborsShort(st, view && view.counts ? view.counts : undefined) || {}; } catch (e) { return {}; }
  }
  const readyIn = (st, view, id) => !(view && view.counts) && L().judge(st).open.indexOf(id) >= 0;
  // 손님 목록, 이웃 목록, 가게 카드가 함께 쓰는 한 줄 규칙
  function stateText(n, m, short, ready) {
    const g = T().guest;
    if (n < m) return g.missing(m - n);
    return ready ? g.ready : short > 0 ? g.short(short) : g.full;
  }

  const roomOf = (view) => (view && view.room) || { mode: 'solo' };
  const inGuestRoom = (view) => roomOf(view).mode === 'guest';
  // 아직 없는 값은 해가 없는 값으로 읽는다 (ready true, early false)
  const roomReady = (room) => room.ready !== false;
  const roomEarly = (room) => room.early === true;
  // 예약할 수 없는 휴대폰: 가게 화면의 상태가 아직 없거나, 16시 전이거나, 가게 화면이 닫혔다. 기다리는 카드만 둔다
  const roomWaiting = (room) => room.mode === 'guest' && (!roomReady(room) || roomEarly(room) || room.status === 'gone');
  function roomLineText(room) {
    const R = T().room;
    return { connecting: R.connecting, lost: R.lost, gone: R.gone }[room.status] || '';
  }

  // 연결이 끊겼거나 방금 누른 것이 가게에 닿지 않았을 때의 한 줄. 별일 없으면 빈 글
  const roomNews = (room) => roomLineText(room) || (room.missed ? T().room.missed : '');

  // ---------- 고르는 단추 묶음 (radiogroup) ----------
  // 화살표로 옮기면 바로 고른다. 고른 단추만 Tab으로 들어간다
  // 칸 너비가 같은 묶음(seg-even)은 고른 칸 뒤의 바탕이 미끄러져 옮겨 간다. 위치는 --at으로 css에 넘긴다
  function radios(o) {
    const el = h('div', { role: 'radiogroup', class: o.kind, 'aria-labelledby': o.labelledby, 'aria-label': o.label });
    let value = null;
    const btns = o.options.map((opt) => h('button', {
      type: 'button', role: 'radio', class: 'opt', 'aria-checked': 'false', tabindex: '-1',
      on: { click: () => { if (opt.value !== value) o.onChange(opt.value); } }
    }, opt.text));
    el.addEventListener('keydown', (e) => {
      const i = btns.indexOf(document.activeElement);
      if (i < 0) return;
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      let j = null;
      if (step) j = (i + step + btns.length) % btns.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = btns.length - 1;
      if (j === null) return;
      e.preventDefault();
      btns[j].focus();
      if (o.options[j].value !== value) o.onChange(o.options[j].value);
    });
    add(el, btns);
    el.style.setProperty('--n', String(btns.length));
    function set(v) {
      value = v;
      let at = -1;
      btns.forEach((b, i) => {
        const on = o.options[i].value === v;
        if (on) at = i;
        setAttr(b, 'aria-checked', on ? 'true' : 'false');
        setAttr(b, 'tabindex', on ? '0' : '-1');
      });
      if (at < 0 && btns[0]) setAttr(btns[0], 'tabindex', '0');
      if (el.style.getPropertyValue('--at') !== String(Math.max(0, at))) el.style.setProperty('--at', String(Math.max(0, at)));
      setAttr(el, 'data-none', at < 0 ? 'true' : null);
    }
    return { el, set };
  }

  // ---------- 늘리고 줄이는 칸 ----------
  // 위 줄: 이름과 바로 뒤의 작은 표시. 아래 줄: [-] 값 [+]. 두 칸을 나란히 놓아도 한 화면에 들어가게 작게 만든다
  function stepper(o) {
    const lid = nid('step');
    const value = h('output', { class: 'step-value num', 'aria-live': 'polite' });
    const press = (fn, btn) => () => { if (fn && btn.getAttribute('aria-disabled') !== 'true') fn(); };
    const less = h('button', { type: 'button', class: 'step-btn', 'aria-label': o.label + ' ' + o.lessText }, icon('minus'));
    less.addEventListener('click', press(o.onLess, less));
    const more = h('button', { type: 'button', class: 'step-btn', 'aria-label': o.label + ' ' + o.moreText }, icon('plus'));
    more.addEventListener('click', press(o.onMore, more));
    const slot = h('span', { class: 'step-slot' });
    const el = h('div', { class: 'stepper', role: 'group', 'aria-labelledby': lid },
      h('div', { class: 'step-top' }, h('span', { class: 'step-label', id: lid, text: o.label }), slot),
      h('div', { class: 'step-ctl' }, less, value, more));
    function set(text, canLess, canMore) {
      setText(value, text);
      setAttr(less, 'aria-disabled', canLess ? null : 'true');
      setAttr(more, 'aria-disabled', canMore && o.onMore ? null : 'true');
    }
    return { el, slot, set };
  }

  // ---------- 예약 칸 ----------
  // 한 칸 = 필요한 예약 하나. 한 예약은 불빛, 남은 예약은 빈 칸. 필요한 수보다 더 모인 예약은 세지 않는다
  function meterBar() {
    const el = h('span', { class: 'meter', 'aria-hidden': 'true' });
    return {
      el,
      set(n, m) {
        const want = Math.max(0, Math.min(40, m | 0));
        while (el.children.length < want) el.appendChild(h('span', { class: 'sq' }));
        while (el.children.length > want) el.removeChild(el.lastChild);
        Array.from(el.children).forEach((q, i) => flag(q, 'is-on', i < n));
      }
    };
  }

  // 사람 m명 중 n명이 예약했다. 수를 세지 않아도 보인다
  function peopleRow() {
    const el = h('span', { class: 'people', 'aria-hidden': 'true' });
    // 다른 글리프와 같은 24 격자, 선 1.5, 둥근 이음: 머리와 어깨
    const person = () => sv('svg', { viewBox: '0 0 24 24', class: 'person' },
      sv('path', { d: 'M12 11.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7zM5.5 19.5a6.5 6.5 0 0 1 13 0z', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    return {
      el,
      set(n, m) {
        while (el.children.length < m) el.appendChild(person());
        while (el.children.length > m) el.removeChild(el.lastChild);
        Array.from(el.children).forEach((p, i) => flag(p, 'is-on', i < n));
      }
    };
  }

  function head(eyebrowText, titleText, big) {
    const eyebrow = h('p', { class: 'eyebrow', text: eyebrowText || '' });
    const title = h('h1', { class: 'title' + (big ? ' title-hero' : ''), tabindex: '-1' });
    put(title, titleText || '');
    return { eyebrow, title };
  }

  // 눌러서 펴는 자세한 내용. 줄 전체가 단추이고 키보드로도 펴진다
  function fold(titleText, body, cls) {
    const el = h('details', { class: 'fold' + (cls ? ' ' + cls : '') },
      h('summary', {}, h('span', { text: titleText }), icon('chevron')), h('div', { class: 'fold-body' }, body));
    // 아래쪽에서 펴면 내용이 단추 줄 뒤에 숨는다. 편 글이 보이게 올리되, 누른 제목이 위로 넘어가지는 않게 한다
    el.addEventListener('toggle', () => {
      const box = el.open && el.closest('.panel-scroll');
      if (!box) return;
      const a = el.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const by = Math.min(a.bottom - b.bottom + 12, a.top - b.top - 8);
      if (by > 4) box.scrollBy({ top: by, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    return el;
  }


  // ---------- 화면: 16시 조건 ----------
  function buildCondition(act, state) {
    const c = T().condition;
    const TR = S().TRADES;
    const { title } = head('', c.title);
    // 휴대폰에서는 그림에 알약이 없으므로 머리글 앞에 작은 '가상'을 둔다 (넓은 화면에서는 css가 숨긴다)
    const eyebrowText = h('p', { class: 'eyebrow' });
    const eyebrow = h('div', { class: 'eyebrow-row' }, tag(T().tag.virtual, 'virtual'), eyebrowText);

    // 작은 이름을 위에 두고 그 아래에 고르는 단추 묶음을 둔다
    function group(labelText, groups, cls) {
      const id = nid('lab');
      const rs = groups.map((g) => radios(Object.assign({ kind: 'seg', labelledby: g.label ? null : id }, g)));
      return { el: h('div', { class: 'choice' + (cls ? ' ' + cls : '') }, h('span', { class: 'choice-label', id, text: labelText }), h('div', { class: 'choice-ctl' }, rs.map((r) => r.el))), rs };
    }
    const trade = group(c.trade, [{ kind: 'seg seg-fill', options: Object.keys(TR).map((t) => ({ value: t, text: TR[t].name })), onChange: (v) => act.setMy({ trade: v }) }], 'choice-trade');
    const staff = group(c.staff, [{ options: [{ value: 'small', text: c.small }, { value: 'big', text: c.big }], onChange: (v) => act.setMy({ big: v === 'big' }) }], 'choice-staff');
    const stay = group(c.stayer, [
      { options: [{ value: 'owner', text: c.owner }, { value: 'staff', text: c.employee }], onChange: (v) => act.setMy({ stayer: v }) },
      { label: c.peopleLabel, options: [1, 2].map((n) => ({ value: n, text: c.people(n) })), onChange: (v) => act.setMy({ people: v }) }
    ], 'choice-stay');

    // 소품점: 결제 1건 금액과 원가 비율을 직접 넣는다
    function field(labelText, unit, mode, hintText, read) {
      const id = nid('in');
      const input = h('input', { id, class: 'input num', type: 'text', inputmode: mode, required: true,
        autocomplete: 'off', spellcheck: 'false', 'aria-describedby': id + '-hint' });
      const hint = h('p', { id: id + '-hint', class: 'fine', text: hintText, 'aria-live': 'polite' });
      const check = (done) => {
        const ok = read(input, done);
        const invalid = !ok && (done || !!input.value.trim());
        setAttr(input, 'aria-invalid', invalid ? 'true' : null);
        flag(hint, 'form-warning', invalid);
        setText(hint, invalid ? hintText + ' 범위로 입력해 주세요.' : hintText);
      };
      input.addEventListener('input', () => check(false));
      input.addEventListener('blur', () => check(true));
      return { input, el: h('div', { class: 'field' },
        h('label', { for: id, class: 'field-label', text: labelText }),
        h('div', { class: 'field-box' }, input, h('span', { class: 'field-unit', 'aria-hidden': 'true', text: unit })), hint) };
    }
    const parse = (s) => {
      const t = String(s).trim();
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(t)) return null;
      return Number(t.replace(/,/g, ''));
    };
    const ticket = field(c.ticket, c.ticketUnit, 'numeric', '1,000~1,000,000원', (input, done) => {
      const n = parse(input.value);
      const ok = Number.isInteger(n) && S().validTicket(n);
      act.setMy({ ticket: ok ? n : null });
      if (done && ok) input.value = T().num(n);
      return ok;
    });
    const cost = field(c.cost, c.costUnit, 'decimal', '0~95%', (input) => {
      const n = parse(input.value);
      const ok = n !== null && S().validCost(n / 100);
      act.setMy({ costRate: ok ? n / 100 : null });
      return ok;
    });
    function fillFields(my) {
      ticket.input.value = my.ticket !== null ? T().num(my.ticket) : '';
      cost.input.value = my.costRate !== null ? String(Number((my.costRate * 100).toFixed(6))) : '';
    }
    fillFields(state.my);
    const ownBtn = h('button', { type: 'button', class: 'btn-chip own-btn', on: { click: () => act.setMy({ own: !cur.my.own }) } });
    // 성수가 아닌 지역: 금액이 성수의 예시라는 것을 제안 바로 아래에서 말한다
    const goodsNote = h('p', { class: 'fine' });
    const goods = h('div', { class: 'goods' }, goodsNote, h('div', { class: 'fields' }, ticket.el, cost.el));

    const wageV = h('dd', { class: 'num' });
    const wageT = h('dt', {});
    const leftV = h('dd', { class: 'num' });
    const leftT = h('dt', {});
    const need = h('p', { class: 'need' });
    const sug = h('p', { class: 'suggest', 'aria-live': 'polite' });
    // 오는 비율 20%, 30%, 50%일 때 필요한 예약 수를 나란히 둔다
    const compare = h('dl', { class: 'rates' });
    const compareBox = h('div', { class: 'rates-box' }, h('p', { class: 'fine', text: c.basis.compare }), compare);
    const lines = h('dl', { class: 'calc-lines' },
      h('div', {}, wageT, wageV),
      h('div', {}, leftT, leftV));
    const calc = h('div', { class: 'calc' }, sug, ht('p', { class: 'fine' }, c.safe));
    // 한도를 넘었을 때의 설명은 바꿀 값 바로 아래에 둔다
    const overNote = h('p', { class: 'fine form-warning', role: 'status' });
    const empty = ht('p', { class: 'calc-empty' }, c.goodsEmpty);

    const stepM = stepper({ label: c.pledges, lessText: c.less, moreText: c.more,
      onLess: () => act.setCondition({ m: mineOf(cur).m - 1 }), onMore: () => act.setCondition({ m: mineOf(cur).m + 1 }) });
    const stepK = stepper({ label: c.neighbors, lessText: c.less, moreText: c.more,
      onLess: () => act.setCondition({ k: mineOf(cur).k - 1 }), onMore: () => act.setCondition({ k: mineOf(cur).k + 1 }) });
    const sugMark = tag('', 'plain');
    const sugBtn = h('button', { type: 'button', class: 'btn-chip', on: { click: act.useSuggestion } }, c.toSuggested);
    stepM.slot.append(sugMark, sugBtn);
    const meMark = tag('', 'plain');
    stepK.slot.append(meMark);

    const basisList = h('ul', { class: 'basis-list' });
    const basis = h('details', { class: 'basis' }, h('summary', {}, h('span', { text: c.basisTitle }), icon('chevron')), basisList, compareBox);

    // 정할 것(예약, 이웃)과 까닭 한 줄이 먼저다. 업종과 직원은 눌러서 편다
    const fitNow = h('span', { class: 'fold-now' });
    const fit = fold(c.fitTitle, [
      h('div', { class: 'choices' }, trade.el, h('div', { class: 'choice-row' }, staff.el, stay.el)),
      ownBtn, goods, empty, overNote, lines, need, basis,
      h('button', { type: 'button', class: 'btn-text own-sources', on: { click: act.sources } }, icon('doc'), h('span', { text: T().header.sources }))], 'fit');
    fit.querySelector('summary > span').appendChild(fitNow);
    const steps = h('div', { class: 'steppers' }, stepM.el, stepK.el);
    const hadPledges = Object.keys(state.pledges).length > 0;
    const resetNote = h('p', { class: 'fine form-note' });
    const aloneNote = h('p', { class: 'suggest', role: 'status' });
    const el = h('div', { class: 'screen screen-condition' },
      eyebrow, title, resetNote, aloneNote, steps, calc, fit, A.ad && A.ad.owner ? A.ad.owner() : null);

    let cur = state;
    let lastBasis = '';
    let wasOwn = state.my.trade + state.my.own;
    const deposit = A.noshow && A.noshow.condition && A.noshow.condition(el, fit, () => mineOf(cur).id, () => mineOf(cur));
    function update(st) {
      cur = st;
      if (deposit) deposit.sync();
      const my = st.my;
      const mine = mineOf(st);
      const r = S().calc(my);
      setText(eyebrowText, c.eyebrow(L().label(mine)));
      trade.rs[0].set(my.trade);
      staff.rs[0].set(my.big ? 'big' : 'small');
      stay.rs[0].set(my.stayer);
      stay.rs[1].set(my.people);
      const isGoods = my.trade === 'goods';
      const typed = isGoods || my.own;
      if (wasOwn !== my.trade + my.own) { wasOwn = my.trade + my.own; fillFields(my); }
      show(ownBtn, !isGoods);
      setText(ownBtn, my.own ? c.ownOff : c.ownOn);
      put(goodsNote, isGoods ? c.goods : c.ownNote);
      const allowed = r.ready && !r.over;
      show(resetNote, hadPledges);
      if (hadPledges) setText(resetNote, Object.keys(st.pledges).length
        ? '설정을 바꾸면 이전 예약을 지우고 새로 시작해요.'
        : '새 시연이에요. 이전 예약은 옮기지 않았어요.');
      show(steps, allowed);
      show(goods, typed);
      show(calc, allowed);
      show(lines, r.ready);
      show(need, allowed);
      show(empty, typed && !r.ready);
      const one = S().alone(my);
      show(aloneNote, one !== null);
      if (one !== null) put(aloneNote, c.aloneWhy(T().num(r.required), one));
      show(overNote, r.ready && r.over && one === null);
      setText(fitNow, c.fitNow(TR[my.trade].name, my.big, my.stayer === 'owner', my.people));
      // 고칠 값이 있으면 접어 두지 않는다
      if (!allowed) fit.open = true;
      if (r.ready) {
        put(wageT, c.wage(my.stayer === 'owner', my.people));
        setText(wageV, T().range(r.wageMin, r.wageMax, '원'));
        setText(leftV, T().won(r.left));
        put(leftT, typeof c.left === 'function' ? c.left(T().won(r.ticket)) : c.left);
        put(need, c.need(r.needMin, r.needMax));
        if (r.over) {
          put(overNote, '온 비율 ' + Math.round(r.visitRate * 100) + '%라면 예약 ' + T().num(r.required) +
            '명이 필요해요. 시연 한도 ' + S().MAX_PLEDGES + '명으로는 인건비가 ' +
            T().won(r.shortfall) + ' 부족해요. 넣은 값을 확인하거나 다른 업종을 골라 주세요.');
        } else {
          put(sug, st.last ? c.lastNight(st.last, L().advised(st)) : c.suggest(r.pledges, r.visitRate));
        }
      }
      stepM.set(c.pledgesValue(mine.m), mine.m > L().M_MIN, mine.m < L().M_MAX);
      stepK.set(c.neighborsValue(mine.k), mine.k > L().K_MIN, mine.k < L().K_MAX);
      const want = L().advised(st);
      const same = allowed && mine.m === want;
      setText(sugMark, allowed ? c.suggested(want) : '');
      show(sugMark, same);
      show(sugBtn, allowed && !same);
      setText(meMark, typeof c.withMe === 'function' ? c.withMe(mine.k + 1) : '');
      const b = c.basis;
      show(compareBox, r.ready);
      compare.replaceChildren(...r.compare.map((x) => h('div', { class: 'rate' + (x.pct === Math.round(r.visitRate * 100) ? ' is-now' : '') },
        h('dt', { text: b.compareRate(x.pct) }), h('dd', { class: 'num', text: b.compareValue(x.pledges) }))));
      const basisLines = [
        typed ? null : b.ticket(T().won(TR[my.trade].ticket), TR[my.trade].stat),
        isGoods ? b.leftGoods : my.own ? b.leftOwn : b.left,
        b.wage, b.premium, b.rate, b.loss
      ].filter(Boolean);
      const key = basisLines.join('|');
      if (key !== lastBasis) {
        lastBasis = key;
        basisList.replaceChildren(...basisLines.map((t) => ht('li', {}, t)));
      }
    }
    // 조건은 바로 위 두 칸에 보이므로 아래 줄에 다시 쓰지 않는다
    return {
      el, title, update,
      bar() {
        const r = S().calc(cur.my);
        if (S().alone(cur.my) !== null) return { main: { text: c.alone, run: () => act.setMy({ people: 1 }) } };
        const message = !r.ready ? '결제액과 원가를 확인해 주세요' : r.over ? '시연 한도를 넘었어요' : '';
        return { main: { text: message || c.submit, disabled: !!message, run: act.submit } };
      }
    };
  }

  // 지금 확인하면 어떻게 되는지 한 줄로. 손님이 모이는 동안에는 바뀌는 예상 대신 '모이는 중'
  function meterText(state, view) {
    const g = T().guest;
    if (view && view.counts) return { text: g.gathering, on: false };
    const j = L().judge(state);
    const solo = state.role === 'guest' && view && !inGuestRoom(view) && !view.together;
    const chosen = solo && state.pledges[view.visitor];
    if (chosen && j.open.includes(chosen)) {
      return { text: g.guestChosen(labelOf(state, chosen), j.open.length - 1), on: true };
    }
    if (chosen && L().count(state, chosen) === 1) {
      const shop = L().shopOf(state, chosen);
      if (shop && shop.m > 1) return { text: T().noshow.firstGuest(shop.m, shop.k), on: false };
    }
    if (j.lit) return { text: (inGuestRoom(view) ? g.meterOnRoom : g.meterOn)(j.open.length), on: true };
    const near = L().closest(state);
    if (solo && !chosen && near && near.total > 0 && near.adds.length === 1 && near.ids.includes(near.adds[0].id)) {
      return { text: g.guestNear(labelOf(state, near.adds[0].id), near.total, near.open - 1), on: false };
    }
    if (near && near.total > 0 && state.role === 'shop' && !inGuestRoom(view) && near.ids.indexOf(mineOf(state).id) < 0) return { text: g.meterOthers, on: false };
    if (near && near.total > 0) return { text: g.meterOff(near.total, near.open, near.adds.length === 1 ? labelOf(state, near.adds[0].id) : ''), on: false };
    return { text: g.meterFar, on: false };
  }
  const meterVariants = () => [T().guest.meterOff(88, 8, '디저트 B'), T().guest.meterFar, T().guest.meterOn(8), T().guest.guestNear('디저트 B', 88, 7), T().guest.guestChosen('디저트 B', 7), T().guest.gathering];
  function meterBarOf(state, view) {
    const m = meterText(state, view);
    return { text: m.text, on: m.on, variants: meterVariants() };
  }

  // 휴대폰 손님의 연결 상태 한 줄과 '혼자 해 보기'. 연결되어 있으면 숨는다
  function roomStatus(act) {
    const line = h('p', { class: 'room-line', role: 'status' });
    const alone = h('button', { type: 'button', class: 'btn btn-soft' }, T().room.alone);
    alone.addEventListener('click', (e) => { if (!blocked(alone, e)) act.alone(); });
    const el = h('div', { class: 'room-status', hidden: true }, line, alone);
    return {
      el,
      set(view) {
        const room = roomOf(view);
        const t = room.mode === 'guest' ? roomNews(room) : '';
        show(el, !!t);
        put(line, t);
        show(alone, room.mode === 'guest' && room.status === 'gone');
        arm(alone, room.status || '');
      }
    };
  }

  // ---------- 화면: 17시 예약, 가게 ----------
  function buildShop(act) {
    const s = T().shop;
    const c = T().condition;
    const { eyebrow, title } = head('', '');
    const big = h('p', { class: 'mine-big num' });
    const people = peopleRow();
    const mineCount = h('div', { class: 'mine-count' }, big, people.el);

    // QR 카드는 휴대폰이 들어올 수 있을 때(가게가 방을 열었을 때)만 있다
    const qrId = nid('qr');
    const qrImg = h('div', { class: 'qr-img' });
    const qrLive = h('p', { class: 'qr-live', 'aria-live': 'polite' });
    const qrBig = h('button', { type: 'button', class: 'btn btn-soft qr-big' }, s.qrBig);
    qrBig.addEventListener('click', () => openBoard(qrBig));
    const qr = h('section', { class: 'card-box qr', 'aria-labelledby': qrId, hidden: true },
      h('h2', { class: 'h3', id: qrId, text: s.qrTitle }),
      h('div', { class: 'qr-row' }, qrImg, h('div', { class: 'qr-text' }, ht('p', { class: 'fine' }, s.qrBody), qrLive, qrBig)));

    // 16시가 지나면 낮추기만 된다. [+]는 꺼진 채로 두어 두 칸의 모양을 16시 화면과 같게 한다
    const stepM = stepper({ label: c.pledges, lessText: c.less, moreText: c.more, onLess: () => act.setCondition({ m: mineOf(cur).m - 1 }) });
    const stepK = stepper({ label: c.neighbors, lessText: c.less, moreText: c.more, onLess: () => act.setCondition({ k: mineOf(cur).k - 1 }) });
    const nbList = h('ul', { class: 'nb-list' });
    const el = h('div', { class: 'screen screen-shop' }, eyebrow, title, mineCount, qr,
      h('div', { class: 'folds' },
        fold(s.lower, [ht('p', { class: 'fine' }, s.lowerNote), h('div', { class: 'steppers' }, stepM.el, stepK.el)], 'lower'),
        fold(s.neighbors, nbList, 'neighbors')));
    const nbRows = new Map();
    let cur = null;
    let svgKey = '';
    function update(st, view) {
      cur = st;
      const mine = mineOf(st);
      const n = countOf(st, view, mine.id);
      const label = L().label(mine);
      setText(eyebrow, s.eyebrow(label));
      put(title, s.title(n, mine.m));
      setText(big, T().guest.count(n, mine.m));
      setAttr(mineCount, 'aria-label', s.count(n, mine.m));
      setAttr(mineCount, 'role', 'group');
      people.set(Math.min(n, mine.m), mine.m);
      const room = roomOf(view);
      const hosting = room.mode === 'host' && !!room.svg;
      show(qr, hosting);
      if (hosting && svgKey !== room.svg) {
        svgKey = room.svg;
        qrImg.replaceChildren(svgNode(room.svg));
      }
      // 발표하는 노트북의 연결이 끊기면 여기서 바로 알 수 있게 한다
      put(qrLive, !hosting ? '' : room.status === 'lost' ? T().room.lost : room.people > 0 ? s.qrLive(room.people) : '');
      stepM.set(c.pledgesValue(mine.m), mine.m > L().M_MIN, false);
      stepK.set(c.neighborsValue(mine.k), mine.k > L().K_MIN, false);
      const sm = shortMap(st, view);
      st.shops.filter((x) => !x.mine).forEach((x) => {
        let r = nbRows.get(x.id);
        if (!r) {
          const bar = meterBar();
          r = { name: h('span', { class: 'row-name' }), cond: h('span', { class: 'nb-cond' }), count: h('span', { class: 'row-count num' }), miss: h('span', { class: 'row-miss' }), bar };
          r.el = h('li', { class: 'nb' }, h('p', { class: 'nb-head' }, r.name, h('span', { class: 'nb-now' }, r.count, r.miss)), bar.el, r.cond);
          nbRows.set(x.id, r);
          nbList.appendChild(r.el);
        }
        const k = countOf(st, view, x.id);
        setText(r.name, L().label(x));
        setText(r.count, T().guest.count(k, x.m));
        setText(r.miss, stateText(k, x.m, sm[x.id] || 0, readyIn(st, view, x.id)));
        flag(r.miss, 'is-short', k >= x.m && (sm[x.id] || 0) > 0);
        setText(r.cond, s.condition(x.k, x.m));
        r.bar.set(k, x.m);
      });
    }
    return {
      el, title, update, qrBig,
      bar(st, view) {
        const judge = { text: T().guest.judge, run: act.judge };
        // 혼자 하는 시연에서는 손님이 되어 모자란 예약을 채워 볼 수 있다. 이미 열 수 있거나 예약했으면 바로 결과로 간다
        const be = !L().judge(st).lit && !st.pledges[view.visitor] && !roomOf(view).people;
        return { status: meterBarOf(st, view), main: be ? { text: T().guest.be, run: () => act.role('guest') } : judge, side: be ? judge : null };
      }
    };
  }

  // QR 그림(svg 글)을 노드로 만든다
  function svgNode(text) {
    const tpl = document.createElement('template');
    tpl.innerHTML = text;
    return tpl.content;
  }

  // ---------- 20시 30분 결과 확인 ----------
  function roundItem(state, r, lit) {
    const J = T().judge;
    const li = h('li', { class: 'round' },
      h('p', { class: 'round-head' }, h('span', { class: 'round-n', text: J.round(r.n) }), h('span', { class: 'round-what', text: J.checking(r.on.length) })));
    if (r.failed.length) {
      li.appendChild(h('ul', { class: 'round-fails' }, r.failed.map((f) => h('li', { class: 'round-fail' },
        h('span', { class: 'round-shop', text: labelOf(state, f.id) }),
        h('span', { class: 'round-why', text: L().shortReason(f) })))));
    } else {
      li.appendChild(h('p', { class: 'round-ok' + (lit ? ' is-lit' : '') }, lit ? bulb() : null, h('span', { text: J.allOk(r.on.length) })));
    }
    return li;
  }
  // 화면 읽기에 들려줄 한 줄: 몇 차, 빠지는 가게와 까닭
  function roundSpeech(state, r) {
    const J = T().judge;
    const what = r.failed.length
      ? r.failed.map((f) => labelOf(state, f.id) + ' ' + L().shortReason(f)).join(', ')
      : J.allOk(r.on.length);
    return J.round(r.n) + '. ' + what + '.';
  }
  function roundsEnd(j) {
    const last = j.rounds[j.rounds.length - 1];
    return !last || last.failed.length ? h('li', { class: 'round round-none' }, h('p', { class: 'round-ok', text: T().judge.none })) : null;
  }

  function buildPlay(act) {
    const { title } = head('', T().judge.title);
    const list = h('ol', { class: 'rounds rounds-live' });
    // 건너뛰기는 제목 바로 아래에 둔다. 장면이 저절로 끝나는 순간에 눌러도 그 자리에는 결과의 글만 있어서
    // 다음 단추(보고서, 사장님)가 잘못 눌리지 않는다
    const skip = h('button', { type: 'button', class: 'btn btn-soft play-skip', on: { click: act.skip } }, T().judge.skip);
    const el = h('div', { class: 'screen screen-play' }, title, skip, list);
    const nowWhat = h('span', { class: 'round-what' });
    const nowN = h('span', { class: 'round-n' });
    const nowRow = h('li', { class: 'round round-now' }, h('p', { class: 'round-head' }, nowN, nowWhat));
    let shown = 0;
    return {
      el, title,
      update(st, view) {
        const j = st.result || L().judge(st);
        const want = Math.min(j.rounds.length, view.play ? view.play.shown : j.rounds.length);
        const said = [];
        while (shown < want) {
          list.appendChild(roundItem(st, j.rounds[shown], j.lit));
          said.push(roundSpeech(st, j.rounds[shown]));
          shown += 1;
          if (shown === j.rounds.length) {
            const end = roundsEnd(j);
            if (end) {
              list.appendChild(end);
              said.push(T().judge.none);
            }
          }
        }
        // 다음에 볼 차례를 먼저 적어 둔다. 첫 결과가 나오기 전에도 빈 화면이 아니다
        const next = j.rounds[shown];
        if (next) {
          setText(nowN, T().judge.now(next.n));
          setText(nowWhat, T().judge.checking(next.on.length));
          list.appendChild(nowRow);
        } else if (nowRow.parentNode) list.removeChild(nowRow);
        if (said.length) announce(said.join(' '));
      },
      bar() { return { wait: T().judge.wait }; }
    };
  }

  // 사장님이 준비할 손님 수. 조건을 제안할 때와 같은 비율로 본다
  function ownCome(st, id) {
    const n = L().count(st, id);
    return T().result.ownCome(n, Math.max(1, Math.round((n * S().VISIT_PCT) / 100)));
  }
  // 결과를 본 사람에게 가장 쓸모 있는 한 문장: 내가 예약한 가게(가게라면 내 가게)가 여는지, 꺼진 밤이면 얼마나 모자랐는지
  function resultLine(st, view, j) {
    const r = T().result;
    if (!j.lit) {
      const near = L().closest(st);
      const own = st.role === 'shop' && !inGuestRoom(view);
      const off = own && st.result ? st.result.off[mineOf(st).id] : null;
      if (st.shops.length < L().MIN_OPEN) return r.closestFew(st.shops.length);
      if (!near || !near.total) return r.closestFar;
      if (off && near.ids.indexOf(mineOf(st).id) < 0) return r.ownSafe + ' ' + (off.reason === 'pledges' ? r.ownFewPledges : r.ownFewShops)(Math.max(1, off.need - off.have));
      return (st.role === 'shop' && !inGuestRoom(view) ? r.ownSafe + ' ' : '') + r.closest(near.adds.map((a) => r.closestItem(st.role === 'shop' && !inGuestRoom(view) && L().shopOf(st, a.id).mine ? r.us : labelOf(st, a.id), a.n)).join(', '), near.open);
    }
    const shop = st.role === 'shop' && !inGuestRoom(view) ? mineOf(st).id : st.pledges[view.visitor];
    if (!shop) return r.litBody;
    const label = labelOf(st, shop);
    const own = st.role === 'shop' && !inGuestRoom(view);
    if (j.open.indexOf(shop) >= 0) return own ? r.ownOpen(label, j.open.length - 1) + ' ' + ownCome(st, shop) : r.goingOpen(label);
    const off = j.off[shop];
    const miss = off ? Math.max(1, off.need - off.have) : 1;
    const why = off && off.reason === 'pledges' ? r.fewPledges(miss) : r.fewShops(miss);
    return own ? r.ownShut(label, why) + ' ' + r.ownSafe : r.goingShut(label, why);
  }

  function buildResult(act) {
    const r = T().result;
    const { eyebrow, title } = head(r.eyebrow, '');
    const body = h('p', { class: 'lead' });
    // 골목이 켜지지 않은 밤, 손님에게 한 줄: 나서기 전에 알리고 예약은 그대로 끝난다
    const calm = h('p', { class: 'fine off-calm' });
    const status = roomStatus(act);
    const trip = h('p', { class: 'need trip', role: 'status' });
    // 가게에 온 뒤 한 번만 묻는 후기 (FACTS_RULES A12): 어땠어요? 세 답 가운데 하나를 누르면 '후기를 남겼어요'만 남는다.
    // 글 칸도 별도 계정도 없다. 답은 이 기기의 이 저녁에만 있고(view.reviewed) 어떤 수도 바꾸지 않는다
    const rv = T().review;
    const askId = nid('review');
    const reviewDone = h('p', { class: 'review-done', role: 'status', tabindex: '-1' });
    const reviewOpts = h('div', { class: 'review-opts', role: 'group', 'aria-labelledby': askId },
      rv.answers.map((x) => h('button', { type: 'button', class: 'btn btn-soft review-opt', 'data-k': 'review-' + x.id, text: x.text,
        on: { click() {
          act.review(x.id);
          // 누른 단추가 사라져도 포커스는 남은 한 줄에 둔다. 발표 키(1, 3, 5, 6)는 문서가 받으므로 그대로 듣는다
          if (!reviewDone.hidden && reviewDone.focus) reviewDone.focus({ preventScroll: true });
        } } })));
    const reviewAsk = h('div', { class: 'review-ask' }, h('p', { class: 'review-q', id: askId, text: rv.ask }), reviewOpts);
    const review = h('section', { class: 'review', 'data-k': 'review', 'aria-labelledby': askId, hidden: true },
      reviewAsk, reviewDone, h('p', { class: 'fine review-who', text: rv.who }));
    // 내 예약 하나가 한 일과, 그 예약을 다른 가게에 했을 때의 밤으로 가는 단추
    const mark = h('p', { class: 'effect-line' });
    const other = h('button', { type: 'button', class: 'btn btn-soft', on: { click: act.other } }, r.other);
    // 사장님의 꺼진 밤: 내 가게에 한 명이 더 예약했다면
    const more = h('button', { type: 'button', class: 'btn btn-soft effect-more', 'data-k': 'one-more', on: { click: () => act.more() } }, r.more);
    const effect = h('div', { class: 'effect' }, mark, other);
    // 사장님에게는 위의 한 문장(모자란 수) 바로 아래에 둔다
    const moreRow = h('div', { class: 'actions effect-more-row' }, more);
    const openList = h('ul', { class: 'open-list', 'aria-label': r.openList });
    const nTitle = h('p', { class: 'notice-title' });
    const nBody = h('p', { class: 'notice-body' });
    const appMark = h('span', { class: 'notice-app', 'aria-hidden': 'true' }, logoMark(false));
    const notice = h('figure', { class: 'notice' },
      h('div', { class: 'notice-card' },
        h('p', { class: 'notice-top' }, appMark, h('span', { class: 'notice-name', text: A.brand ? A.brand.name : '' }), h('span', { class: 'notice-time', text: r.noticeTime })),
        nTitle, nBody),
      ht('figcaption', { class: 'fine' }, r.noticeNote));
    const whyId = nid('why');
    const rounds = h('ol', { class: 'rounds' });
    const offId = nid('off');
    const offList = h('ul', { class: 'off-list' });
    const off = h('section', { class: 'off', 'aria-labelledby': offId }, h('h2', { class: 'h3', id: offId, text: r.notOpen }), offList);
    // 까닭은 위의 한 문장이 먼저 말하고, 가게마다의 자세한 까닭은 접어 둔다
    const why = fold('', [ht('p', { class: 'fine' }, r.rule), off,
      h('section', { class: 'why-rounds', 'aria-labelledby': whyId }, h('h2', { class: 'h3', id: whyId, text: r.why }), rounds)], 'why-fold');
    const whyText = why.querySelector('summary > span');
    const navW = A.navUi && typeof A.navUi.resultWidgets === 'function' ? A.navUi.resultWidgets(act) : null;
    const el = h('div', { class: 'screen screen-result' }, eyebrow, title, effect, body, moreRow, calm, trip, review, status.el, navW ? navW.walkEl : null, openList, navW ? navW.courseEl : null,
      h('div', { class: 'folds' }, why, fold(r.noticeTitle, notice)));
    let key = '';
    return {
      el, title,
      destroy() { if (navW) navW.clear(); },
      update(st, view) {
        const j = st.result || L().judge(st);
        flag(el, 'is-lit', j.lit);
        flag(notice, 'is-lit', j.lit);
        status.set(view);
        put(eyebrow, view.sample ? r.sample(view.sample) : r.eyebrow);
        // 사장님으로 보면 내 가게의 밤이 제목이다
        const own = st.role === 'shop' && !inGuestRoom(view);
        put(title, own ? r.ownTitle(j.open.indexOf(mineOf(st).id) >= 0) : j.lit ? r.litTitle(j.open.length) : r.offTitle);
        const said = own ? '' : A.effect.line(st, view.visitor);
        put(mark, said);
        const oneMore = own && !!view.owner && !j.lit && !!L().oneMore(st);
        show(effect, !!said);
        show(moreRow, oneMore);
        show(other, !own && !inGuestRoom(view) && !!L().elsewhere(st, view.visitor));
        show(more, oneMore);
        put(body, resultLine(st, view, j));
        put(calm, !j.lit && !own ? r.offGuest : '');
        show(calm, !j.lit && !own);
        const gone = st.visit ? labelOf(st, st.visit.id) : '';
        put(trip, !gone ? '' : st.visit.step === 'here' ? r.came(gone) : r.onWay(gone));
        show(trip, !!gone);
        // 후기는 내 가게가 연 밤에 손님이 '가게에 왔어요'를 누른 뒤에만. 사장님 화면, 방의 노트북, 방에 들어온 휴대폰에는 없다
        const asks = !!(A.guest && A.guest.canReview && A.guest.canReview(st, view));
        const answered = asks ? view.reviewed || '' : '';
        // 가게에 왔어요를 누른 바로 그때 한 번: 물음이 판 아래에 숨어 있으면 판의 글을 올려 보이게 한다.
        // 온 것을 알리는 한 줄(trip)은 판 위에 남긴다 (휴대폰의 낮은 판에서 찾아 내려가지 않게)
        const fresh = asks && review.hidden && !answered;
        show(review, asks);
        if (fresh) {
          const box = el.closest('.panel-scroll');
          const run = () => {
            if (!box || review.hidden) return;
            const b = box.getBoundingClientRect();
            // 한 줄(trip)의 위 여백은 판의 보통 위 여백이되 바로 위 글과의 간격보다 크지 않게: 위 글이 반쯤 잘려 남지 않는다
            let prev = trip.previousElementSibling;
            while (prev && (prev.hidden || !prev.getClientRects().length)) prev = prev.previousElementSibling;
            const t = trip.getBoundingClientRect().top;
            const gap = Math.min(parseFloat(window.getComputedStyle(box).paddingTop) || 0, prev ? Math.max(0, t - prev.getBoundingClientRect().bottom) : 1e9);
            // 아래 가장자리의 흐림(--fade) 위까지 올려 누가 후기를 쓰는지의 한 줄도 흐리지 않게 한다
            const fade = parseFloat(window.getComputedStyle(box).getPropertyValue('--fade')) || 12;
            const most = t - b.top - gap;
            const rr = review.getBoundingClientRect();
            let by = Math.min(rr.bottom + fade - b.bottom, most);
            // 아주 낮은 판(320 x 568)에서는 온 것을 알리는 한 줄을 위에 남기면 누가 후기를 쓰는지의 한 줄이 흐림 속에 남는다.
            // 그때는 그 한 줄을 판 위로 다 넘기고 후기 줄을 판의 맨 위에 둔다 (온 것은 지도의 '왔어요'가 계속 말한다)
            if (rr.bottom + fade - b.bottom > most) {
              const lift = Math.min(parseFloat(window.getComputedStyle(box).paddingTop) || 0, Math.max(0, rr.top - trip.getBoundingClientRect().bottom));
              const alt = rr.top - b.top - lift;
              if (alt > most && rr.height + lift + fade <= b.height) by = alt;
            }
            // 판의 맨 위에 걸려 반쯤 잘리는 덩이(예: 다른 가게에 예약했다면? 단추)가 생기면 그 덩이가 다 넘어가는 자리까지 올리고,
            // 그럴 수 없으면 그 덩이가 다 보이는 자리에서 멈춘다
            Array.from(el.children).forEach((x) => {
              if (x.hidden || !x.getClientRects().length) return;
              const r = x.getBoundingClientRect();
              if (r.top - by < b.top - 1 && r.bottom - by > b.top + 1) by = r.bottom - b.top <= most ? r.bottom - b.top : Math.min(by, r.top - b.top - gap);
            });
            if (by > 4) box.scrollBy({ top: by, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          };
          if (window.requestAnimationFrame) window.requestAnimationFrame(run); else run();
        }
        show(reviewAsk, asks && !answered);
        put(reviewDone, answered ? rv.done : '');
        show(reviewDone, !!answered);
        const nt = L().notice(st, st.role, view.visitor);
        put(nTitle, nt.title);
        put(nBody, nt.body);
        if (navW) navW.update(st, view, j);
        const k = JSON.stringify(j) + st.role;
        if (k === key) return;
        key = k;
        show(openList, j.lit);
        openList.replaceChildren(...j.open.map((id) => h('li', {}, lightMark(labelOf(st, id)))));
        setText(whyText, j.lit ? r.whyLit : r.whyOff);
        rounds.replaceChildren(...j.rounds.map((x) => roundItem(st, x, j.lit)));
        const end = roundsEnd(j);
        if (end) rounds.appendChild(end);
        const closed = st.shops.filter((x) => j.open.indexOf(x.id) < 0);
        show(off, closed.length > 0);
        offList.replaceChildren(...closed.map((x) => h('li', { class: 'off-row' },
          h('span', { class: 'row-name', text: L().label(x) }),
          ht('span', { class: 'off-why' }, j.off[x.id] ? L().longReason(j.off[x.id]) : ''))));
      },
      // 방에 들어온 휴대폰은 보고서를 가게 화면이 열 때 함께 본다.
      // 예약한 가게가 열면 나서고 오는 단추가 먼저다. 꺼진 밤에는 더 넓은 범위로, 가게로 해 본 사람에게는 같은 조건으로 다시
      bar(st, view) {
        if (inGuestRoom(view)) return { wait: T().room.waitReport };
        const j = st.result || L().judge(st);
        const report = { text: r.report, run: act.report };
        const retry = { text: r.retry, run: act.retry };
        if (!j.lit) {
          const wide = !view.owner && A.place.wider(st.place, A.place.bounds(A.maps && A.maps.seongsu));
          // 내 예약을 옮기기만 하면 켜지는 밤이면 그 길을 먼저 준다
          const better = !view.owner && L().elsewhere(st, view.visitor);
          if (better && better.state.result.lit) {
            return { main: { text: r.swap(labelOf(st, better.id)), run: () => act.swap(better.id) }, side: report, more: wide ? { text: r.wider, run: act.wider } : { text: r.later, run: act.restart } };
          }
          return wide ? { main: { text: r.wider, run: act.wider }, side: report, more: { text: r.later, run: act.restart } } : { main: report, side: retry };
        }
        const went = st.visit ? st.visit.step : '';
        if (went === 'left') return { main: { text: r.arrive, run: () => act.visit('here') }, side: report };
        if (went === 'here') return { main: report, side: view.owner ? retry : { text: r.owner, run: act.owner } };
        if (st.role === 'guest' && j.open.indexOf(st.pledges[view.visitor]) >= 0) return { main: { text: r.leave, run: () => act.visit('left') }, side: report };
        return view.owner ? { main: report, side: retry } : { main: { text: r.owner, run: act.owner }, side: report };
      }
    };
  }

  // ---------- 다음 날 보고서 ----------
  function buildReport(act) {
    const host = h('div', { class: 'report-host' });
    const status = roomStatus(act);
    const fallbackTitle = h('h1', { class: 'title', tabindex: '-1', text: T().report.title });
    const el = h('div', { class: 'screen screen-report' }, status.el, host);
    function unavailable(st, guestRoom) {
      // 기록 파일이 없을 때에도 체험한 밤의 결과와 실제 기록을 구분한다.
      const content = [fallbackTitle];
      if (st.result) {
        const n = L().night(st);
        content.push(h('p', { class: 'need', text: '가상 골목 · 늦게 연 가게 ' + n.openCount + '곳 · 예약 ' + n.pledgesTotal + '건' }));
        if (!guestRoom && n.mine.open && n.mine.profit !== null) {
          const m = n.mine;
          content.push(h('p', { class: 'sub', text: m.label + ' · 결제 ' + m.payments + '건 · 매출 ' + T().won(m.sales) }),
            h('p', { class: 'fine', text: '인건비까지 빼면 ' + T().won(Math.abs(m.profit)) +
              (m.profit < 0 ? ' 부족해요.' : ' 남아요.') + ' 전기·난방비는 따로 계산해요.' }));
        }
      }
      content.push(h('p', { class: 'calc-empty form-warning', role: 'alert', text: '밤 기록을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.' }),
        h('button', { type: 'button', class: 'btn btn-soft', on: { click: () => window.location.reload() } }, '다시 불러오기'));
      host.replaceChildren(...content);
    }
    let last = null;
    let lastRoom = null;
    let drawn = false;
    const api = {
      el, title: fallbackTitle,
      update(st, view) {
        status.set(view);
        const guestRoom = inGuestRoom(view);
        if (st === last && guestRoom === lastRoom) return;
        last = st;
        lastRoom = guestRoom;
        drawn = false;
        if (A.nights && Array.isArray(A.nights.nights) && A.nights.nights.length &&
            A.report && typeof A.report.render === 'function') {
          try {
            // 다음 길은 언제나 아래 버튼 줄에 있다
            A.report.render(host, { state: st, owner: !guestRoom, onPayments: act.payments, onNext: act.next, onSources: act.sources });
            drawn = !!host.firstChild;
          } catch (e) { drawn = false; }
        }
        if (!drawn) unavailable(st, guestRoom);
        const t = host.querySelector('h1') || host.querySelector('h2');
        if (t) {
          if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
          api.title = t;
        }
      },
      bar(st, view) {
        if (inGuestRoom(view)) return { main: { text: T().room.alone, run: act.alone } };
        if (drawn && !st.result) return { main: { text: T().night.back, run: () => act.phase('pledge') } };
        if (!view.owner) return { main: { text: T().result.owner, run: act.owner }, side: { text: T().report.again, run: act.again, quiet: true } };
        return { side: { text: T().report.again, run: act.again, quiet: true } };
      },
      destroy() { if (drawn && A.report && typeof A.report.destroy === 'function') { try { A.report.destroy(host); } catch (e) { drawn = false; } } }
    };
    return api;
  }

  // ---------- 바깥 틀 ----------
  let act = null;
  let dom = null;
  let screen = null;
  let screenKey = '';
  let mainRun = null;
  let sideRun = null;
  let moreRun = null;
  let lastState = null;
  let lastView = null;
  let changedAt = -1e9;
  let openedAt = -1e9;
  let lastTap = null;
  const resting = (e) => !!(e && e.detail) && now() - openedAt < OPENED_MS;
  // 화면이 막 바뀌었는데 방금 누른 자리를 또 누른 포인터. 새 화면의 다른 단추를 누르려던 것이 아니다
  function sameTap(e) {
    if (!e.detail) return false;
    if (lastTap && now() - changedAt < SAME_PLACE_MS &&
      Math.abs(e.clientX - lastTap.x) < SAME_PLACE_PX && Math.abs(e.clientY - lastTap.y) < SAME_PLACE_PX) return true;
    lastTap = { x: e.clientX, y: e.clientY };
    return false;
  }

  function screenKeyOf(state, view) {
    if (state.phase === 'pledge') return view.together && state.role === 'guest' && !inGuestRoom(view) ? 'together' : 'pledge-' + state.role;
    if (state.phase === 'result') return view.play ? 'play' : view.other ? 'other' : 'result';
    return state.phase;
  }
  const builders = {
    condition: buildCondition, 'pledge-guest': (a) => A.guest.screen(a), 'pledge-shop': buildShop,
    together: (a) => A.together.screen(a, { openBoard, meter: meterBarOf, first: A.guest.pick }),
    play: buildPlay, result: buildResult, other: (a) => A.effect.screen(a), report: buildReport
  };

  // Always share the canonical individual experience. Room identifiers, presenter and local state never leave the tab.
  function audienceButton(H) {
    const base = (A.roomConfig && A.roomConfig.publicBase) ||
      (document.querySelector('meta[property="og:url"]') || {}).content;
    const code = sv('svg', { width: 17, height: 17, viewBox: '0 0 20 20', fill: 'currentColor', 'aria-hidden': 'true' },
      sv('path', { d: 'M1 1h8v8H1zM3 3v4h4V3zM11 1h8v8h-8zM13 3v4h4V3zM1 11h8v8H1zM3 13v4h4v-4z', 'fill-rule': 'evenodd' }),
      sv('path', { d: 'M4 4h2v2H4zM14 4h2v2h-2zM4 14h2v2H4zM11 11h3v3h-3zM16 11h3v5h-2v-3h-1zM11 16h3v3h-3zM15 15h2v2h2v2h-4z' }));
    const button = h('button', { type: 'button', class: 'top-btn top-demo', 'aria-haspopup': 'dialog',
      'aria-label': H.demo, on: { click: show } }, code,
      h('span', { class: 'demo-label' }, h('span', { class: 'demo-prefix', text: H.prefix }), 'QR'));
    function show() {
      if (document.getElementById('demo-reader')) return;
      const link = h('a', { class: 'demo-link', href: base, target: '_blank', rel: 'noopener noreferrer', text: base });
      const status = h('span', { role: 'status', class: 'demo-message' });
      const copy = h('button', { type: 'button', class: 'demo-copy', text: H.copy, on: { click: async () => {
        try { await navigator.clipboard.writeText(base); status.textContent = H.copied; }
        catch (err) {
          const r = document.createRange();
          r.selectNodeContents(link);
          const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
          status.textContent = H.select;
        }
      } } });
      const qr = h('div', { class: 'demo-tile' });
      if (A.qr) qr.innerHTML = A.qr.svg(base, { level: 'Q', margin: 4, label: H.demo });
      const close = h('button', { type: 'button', class: 'demo-close', 'aria-label': H.close, autofocus: true,
        on: { click: hide } }, sv('svg', { width: 20, height: 20, viewBox: '0 0 20 20', 'aria-hidden': 'true' },
          sv('path', { d: 'M4 4L16 16M16 4L4 16', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' })));
      const dialog = h('dialog', { id: 'demo-reader', 'aria-labelledby': 'demo-title', 'aria-describedby': 'demo-help' },
        h('div', { class: 'demo-panel' }, close, qr,
          h('div', { class: 'demo-body' },
            h('h2', { id: 'demo-title', text: H.scan }),
            h('p', { id: 'demo-help', text: H.solo }),
            link, copy, status)));
      function hide() {
        if (dialog.close) dialog.close();
        dialog.remove(); button.focus({ preventScroll: true });
      }
      dialog.addEventListener('click', (e) => { if (e.target === dialog) hide(); });
      dialog.addEventListener('cancel', (e) => { e.preventDefault(); hide(); });
      dialog.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); hide(); }
      });
      document.body.appendChild(dialog);
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute('open', '');
      close.focus({ preventScroll: true });
    }
    return button;
  }

  function init(root, actions) {
    act = actions;
    const H = T().header;
    // 머리줄
    const logo = logoMark();
    // 가게에서 손님으로 넘어가면 흰 바탕이 옆 칸으로 미끄러져 바뀐 것이 보인다
    const role = radios({ kind: 'seg seg-night seg-even', label: H.roleLabel, options: [{ value: 'shop', text: H.shop }, { value: 'guest', text: H.guest }], onChange: (v) => act.role(v) });
    // 좁은 화면에서는 아이콘을 숨기고 글만 보인다. 데이터 출처는 화면 안에 단추가 있으면 머리줄에서 뺀다
    const restart = h('button', { type: 'button', class: 'top-btn top-restart', 'aria-label': H.restart, on: { click: () => act.again() } }, icon('restart'), h('span', { class: 'top-btn-text', 'aria-hidden': 'true', text: H.restart }));
    // 첫 화면에만 있는 다른 두 길
    const path = (text, run) => h('button', { type: 'button', class: 'top-btn top-path', text, on: { click: run } });
    const together = path(H.together, () => act.together());
    together.setAttribute('aria-label', H.together);
    together.textContent = '';
    together.appendChild(h('span', { class: 'top-together-long', text: H.together }));
    together.appendChild(h('span', { class: 'top-together-short', text: H.short }));
    const owner = path(H.shop, () => act.owner());
    const sources = h('button', { type: 'button', class: 'top-btn top-sources', 'aria-label': H.sources, on: { click: () => act.sources() } }, icon('doc'), h('span', { class: 'top-btn-text', 'aria-hidden': 'true', text: H.sources }));
    const modeSwitch = A.realMode && typeof A.realMode.toggleButton === 'function' ? A.realMode.toggleButton() : null;
    const tourBtn = A.tour && typeof A.tour.button === 'function' ? A.tour.button() : null;
    const header = h('header', { class: 'top' },
      h('p', { class: 'brand' }, logo, h('span', { class: 'brand-name', text: A.brand ? A.brand.name : '' })),
      modeSwitch,
      h('div', { class: 'top-tools' }, tourBtn, audienceButton(H), together, owner, role.el, restart, sources));

    // 그림 자리와 그 위의 알약 하나. 그림은 알약 아래부터 가게를 그린다(setInset)
    const sceneHost = h('div', { class: 'scene-host' });
    // 가상 + 시각 | 지금 이 지도에서 할 일이나 보이는 것
    const capTag = tag(T().scene.virtualShops, 'night');
    const capText = h('span', { class: 'caption-text num' });
    const capDiv = h('span', { class: 'caption-div', 'aria-hidden': 'true' });
    const capNote = h('span', { class: 'caption-note' });
    const caption = h('p', { class: 'pill caption' }, capTag, capText, capDiv, capNote);
    const overlay = h('div', { class: 'stage-over' }, caption);
    // 지도 단추와 자료의 출처. 휴대폰에서는 아래 판 바로 위에 있다
    const SC = T().scene;
    const tool = (kind, label, run) => h('button', { type: 'button', class: 'map-btn', 'aria-label': label, title: label, on: { click: run } }, icon(kind));
    // 지도 단추는 어느 너비에서나 40px 종이 네모 하나에 그림 하나다. 이름은 aria-label과 title이 말한다.
    // 첫 화면: 성수역으로(역 그림), 내 위치(위치 그림). 그 밖: 처음 자리로(네 모서리 그림)
    const mapStation = tool('station', T().place.station, () => act.station());
    const mapHere = tool('here', T().place.here, () => act.here());
    const mapReset = tool('frame', SC.reset, () => act.recenter());
    const tools = h('div', { class: 'map-tools' }, mapStation, mapHere, mapReset, tool('plus', SC.bigger, () => act.zoom(1.5)), tool('minus', SC.smaller, () => act.zoom(1 / 1.5)));
    [...tools.children].slice(-2).forEach((b) => b.setAttribute('data-zoom', ''));
    const credit = h('p', { class: 'map-credit', text: A.map ? A.map.CREDIT : '' });
    const card = buildCard();
    // 알약을 그림보다 먼저 두어 Tab이 왼쪽 위의 알약부터 들른다 (겹침 순서는 css z-index가 정한다)
    const stage = h('section', { class: 'stage' }, overlay, sceneHost, tools, credit, card.el);

    // 패널
    const stops = T().timeline.map((t) => {
      const b = h('button', { type: 'button', class: 'stop', on: { click: () => act.stop(t.id) } },
        h('span', { class: 'stop-time', text: t.time }), h('span', { class: 'stop-dot', 'aria-hidden': 'true' }), h('span', { class: 'stop-name', text: t.name }));
      return { id: t.id, el: b };
    });
    const timeline = h('nav', { class: 'timeline' }, h('ol', { class: 'stops' }, stops.map((s) => h('li', {}, s.el))));
    const scroll = h('div', { class: 'panel-scroll' });
    const statusText = h('p', { class: 'status-text', 'aria-live': 'polite' });
    const statusDot = h('span', { class: 'status-dot', 'aria-hidden': 'true' });
    const ghosts = h('div', { class: 'status-ghosts', 'aria-hidden': 'true' });
    const status = h('div', { class: 'status' }, statusDot, h('div', { class: 'status-lines' }, statusText, ghosts));
    const mainBtn = h('button', { type: 'button', class: 'btn btn-main' });
    mainBtn.addEventListener('click', (e) => { if (mainRun && !resting(e) && !blocked(mainBtn, e)) mainRun(); });
    const sideBtn = h('button', { type: 'button', class: 'btn btn-soft btn-side' });
    sideBtn.addEventListener('click', (e) => { if (sideRun && !resting(e) && !blocked(sideBtn, e)) sideRun(); });
    const wait = h('p', { class: 'wait', role: 'status' });
    const moreBtn = h('button', { type: 'button', class: 'btn btn-soft btn-side', hidden: true });
    moreBtn.addEventListener('click', (e) => { if (moreRun && !resting(e) && !blocked(moreBtn, e)) moreRun(); });
    // 손님 화면의 큰 단추 바로 아래 한 줄(무료라는 안내). 글은 guest.js의 bar()가 주고, 모양은 css/search.css의 .bar-note
    const note = h('p', { class: 'bar-note', hidden: true });
    const bar = h('div', { class: 'bar' }, status, h('div', { class: 'bar-row' }, mainBtn, sideBtn, moreBtn, wait, note));
    const board = buildBoard();
    // 휴대폰의 아래 판을 잡는 손잡이 (넓은 화면에서는 숨는다)
    const grip = h('button', { type: 'button', class: 'sheet-grip',
        'aria-label': H.sheetDown, 'aria-expanded': 'true', 'aria-controls': 'shop-panel-body' },
      h('span', { class: 'sheet-return' },
        sv('svg', { width: 17, height: 17, viewBox: '0 0 20 20', 'aria-hidden': 'true' },
          sv('path', { d: 'M4.5 12.5 10 7l5.5 5.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })),
        H.sheetUp));
    scroll.id = 'shop-panel-body';
    const panel = h('main', { class: 'panel' }, grip, timeline, scroll, board.el, bar);

    const announcer = h('p', { class: 'sr-only', 'aria-live': 'polite' });
    const sheet = buildSheet();
    root.replaceChildren(header, stage, panel, announcer, sheet.el);

    dom = { root, header, mark: logo, role, restart, together, owner, mapStation, mapHere, mapReset, sources, stage, sceneHost, caption, capTag, capText, capDiv, capNote, overlay, card, board, timeline, stops, scroll, status, statusText, statusDot, ghosts, mainBtn, sideBtn, moreBtn, wait, note, bar, panel, announcer, sheet, ghostKey: '' };
    dom.sheetMotion = sheetMotion(root, panel, scroll, grip);
    dom.more = moreWatch(scroll);
    window.addEventListener('resize', () => { if (dom && dom.sheetMotion) dom.sheetMotion.fit(); });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (card.isOpen()) { e.preventDefault(); act.closeCard(true); }
      else if (board.isOpen()) { e.preventDefault(); board.close(true); }
      else {
        // 펴 둔 자세한 내용 안에 포커스가 있으면 접고 그 제목으로 돌아간다
        const at = document.activeElement;
        const fold = at && at.closest ? at.closest('details[open]') : null;
        const sum = fold && fold.querySelector(':scope > summary');
        if (fold && sum && !(at.closest && at.closest('dialog'))) { e.preventDefault(); fold.open = false; sum.focus(); }
        else if (dom && dom.sheetMotion && dom.sheetMotion.mode() !== 'peek') { e.preventDefault(); dom.sheetMotion.reset(); }
      }
    });
    // 카드 밖을 누르면 닫는다. 아래쪽 판(휴대폰)일 때는 그 누름이 다른 일을 하지 않는다
    let swallow = false;
    document.addEventListener('pointerdown', (e) => {
      swallow = false;
      if (card.isOpen() && !card.el.contains(e.target)) {
        swallow = card.isSheet();
        act.closeCard(false);
      }
    }, true);
    document.addEventListener('click', (e) => {
      if (sameTap(e)) {
        swallow = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!swallow) return;
      swallow = false;
      if (card.el.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    return { sceneHost, stage, overlay, panel };
  }

  // ---------- 휴대폰의 아래 판: 손가락을 따라 움직이고 세 자리(낮게, 반, 끝까지)에 선다 ----------
  // 판의 키를 바꾼다(아래 버튼 줄이 늘 화면 안에 있게). 잡은 자리에서 손가락과 1:1로 움직이고, 놓을 때의 빠르기를
  // 이어 가장 가까운 자리로 한 번에 미끄러진다. 양 끝에서는 부드럽게 버틴다. 움직이는 중에도 다시 잡을 수 있다.
  // 손잡이를 누르면 낮게와 위를 오간다. 목록은 맨 위에 있을 때만 판을 끌어내리고, 판이 끝까지 오르기 전에는 판이 먼저 오른다.
  // 손님 목록은 지도만 보는 높이까지 내려간다. 위로 끌거나 손잡이를 누르면 목록을 그대로 되돌린다.
  const SHEET_HALF = 0.75;
  // 판이 설 자리. list: [[이름, 키px], ...] 낮은 것부터, h: 놓은 때의 키, v: 놓을 때의 빠르기(px/ms, 위로 +).
  // tapFrom이 있으면 손잡이를 누른 것: 낮게면 한 칸 위로, 아니면 낮게. 없으면 빠르기만큼 더 간 자리에서 가장 가까운 자리
  function sheetStop(list, h, v, tapFrom) {
    if (!list || !list.length) return 'peek';
    if (tapFrom) return tapFrom === 'peek' ? (list[1] || list[0])[0] : 'peek';
    const aim = h + (v || 0) * 180;
    return list.reduce((best, x) => (Math.abs(x[1] - aim) < Math.abs(best[1] - aim) ? x : best), list[0])[0];
  }
  function sheetMotion(root, panel, scroll, grip) {
    const sideQ = typeof matchMedia === 'function' ? matchMedia('(min-width: 900px), (min-width: 600px) and (max-height: 520px), (max-width: 599.98px) and (max-height: 419.98px)') : null;
    const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let mode = 'peek';
    let drag = null;
    let anim = null;
    let rest = null;
    const on = () => !(sideQ && sideQ.matches) && !root.hasAttribute('data-board') && getComputedStyle(panel).maxHeight !== 'none';
    // 세 자리의 키(px). 같은 틀에서 속성만 바꿔 재고 되돌린다 (그 사이에 그려지지 않는다)
    function canLower() {
      return !!scroll.querySelector('.screen-guest') && !root.hasAttribute('data-board');
    }
    function syncGrip() {
      const down = canLower();
      const label = mode === 'map' ? T().header.sheetUp : down && mode === 'peek' ? T().header.sheetDown : T().header.resize;
      setAttr(grip, 'aria-label', label);
      setAttr(grip, 'aria-expanded', down ? String(mode !== 'map') : null);
    }
    function heights() {
      const keepH = panel.style.height, keepT = panel.style.transition, keepA = panel.getAttribute('data-sheet');
      const keepM = root.getAttribute('data-sheet-moving');
      panel.style.transition = 'none';
      panel.style.height = '';
      setAttr(root, 'data-sheet-moving', null);
      const at = {};
      (canLower() ? ['map', 'peek', 'half', 'full'] : ['peek', 'half', 'full']).forEach((m) => {
        setAttr(panel, 'data-sheet', m === 'peek' ? null : m);
        at[m] = panel.getBoundingClientRect().height;
        if (m === 'peek') panel.style.setProperty('--sheet-list-min', scroll.offsetHeight + 'px');
      });
      setAttr(panel, 'data-sheet', keepA);
      setAttr(root, 'data-sheet-moving', keepM);
      panel.style.height = keepH;
      void panel.offsetHeight;
      panel.style.transition = keepT;
      // 반 자리가 낮은 자리와 거의 같으면 두 자리만 둔다
      const list = [['peek', at.peek]];
      if (at.map && at.map + 40 < at.peek) list.unshift(['map', at.map]);
      if (at.half > at.peek + 48 && at.half < at.full - 48) list.push(['half', at.half]);
      if (at.full > at.peek + 24) list.push(['full', at.full]);
      return list;
    }
    function settled(m) {
      anim = null;
      mode = m;
      syncGrip();
      panel.style.transition = '';
      panel.style.height = '';
      setAttr(panel, 'data-sheet', m === 'peek' ? null : m);
      setAttr(root, 'data-sheet', m === 'peek' ? null : m);
      setAttr(root, 'data-sheet-moving', null);
      rest = null;
      inset();
    }
    function stopAnim() {
      if (!anim) return;
      const hNow = panel.getBoundingClientRect().height;
      panel.removeEventListener('transitionend', anim.end);
      window.clearTimeout(anim.timer);
      panel.style.transition = 'none';
      panel.style.height = hNow + 'px';
      anim = null;
    }
    function go(m, list, v) {
      const target = (list.find((x) => x[0] === m) || list[0])[1];
      if (m === 'map' && scroll.contains(document.activeElement)) document.activeElement.blur();
      const from = panel.getBoundingClientRect().height;
      const dist = Math.abs(target - from);
      if (still() || dist < 1) { settled(m); return; }
      // 놓을 때의 빠르기(px/ms)를 잇는다: 곡선 cubic-bezier(.23,1,.32,1)의 첫 기울기는 약 4.3
      const speed = Math.abs(v || 0);
      const ms = speed > 0.2 ? Math.max(180, Math.min(420, 4.3 * dist / speed)) : 260;
      panel.style.transition = 'none';
      panel.style.height = from + 'px';
      void panel.offsetHeight;
      panel.style.transition = 'height ' + Math.round(ms) + 'ms var(--ease)';
      panel.style.height = target + 'px';
      setSheetVar(target);
      const end = (e) => { if (!e || e.target === panel) { panel.removeEventListener('transitionend', end); window.clearTimeout(timer); settled(m); } };
      const timer = window.setTimeout(end, ms + 80);
      panel.addEventListener('transitionend', end);
      anim = { end, timer, m };
    }
    function setSheetVar(hPx) {
      const box = dom && dom.stage.getBoundingClientRect();
      if (!box || !box.height) return;
      const cap = Math.round(box.height * SHEET_HALF);
      dom.stage.style.setProperty('--sheet', Math.min(cap, Math.max(0, Math.round(hPx))) + 'px');
      setAttr(root, 'data-sheet-high', hPx > cap + 1 ? '' : null);
    }
    // 끝을 넘으면 넘은 만큼의 일부만 따라온다
    const rubber = (over) => over / (1 + Math.abs(over) / 90) * 0.55;
    function begin(y) {
      if (!on()) return false;
      stopAnim();
      const list = heights();
      const h0 = panel.getBoundingClientRect().height;
      if (rest == null) rest = h0;
      drag = { y0: y, h0, list, min: list[0][1], max: list[list.length - 1][1], samples: [[now(), y]], moved: false };
      panel.style.transition = 'none';
      panel.style.height = h0 + 'px';
      setAttr(root, 'data-sheet-moving', '');
      return true;
    }
    function move(y) {
      if (!drag) return;
      const raw = drag.h0 + (drag.y0 - y);
      const hh = raw < drag.min ? drag.min + rubber(raw - drag.min) : raw > drag.max ? drag.max + rubber(raw - drag.max) : raw;
      if (Math.abs(y - drag.y0) > 6) drag.moved = true;
      panel.style.height = hh + 'px';
      setSheetVar(hh);
      drag.samples.push([now(), y]);
      while (drag.samples.length > 2 && drag.samples[drag.samples.length - 1][0] - drag.samples[0][0] > 100) drag.samples.shift();
    }
    function end(tap) {
      if (!drag) return;
      const d = drag;
      drag = null;
      const s = d.samples, a = s[0], b = s[s.length - 1];
      const v = b[0] - a[0] > 0 ? (a[1] - b[1]) / (b[0] - a[0]) : 0; // 위로 +
      const hNow = panel.getBoundingClientRect().height;
      const down = b[1] - d.y0;
      const tapped = tap && !d.moved;
      const hasMap = d.list[0][0] === 'map';
      let dest;
      // 짧고 확실하게 쓸어도 되도록 화면 높이에 따라 필요한 거리를 제한한다.
      if (hasMap && mode === 'map') dest = tapped || down <= -32 || (down <= -14 && v > .4) ? 'peek' : 'map';
      else if (hasMap && mode === 'peek' && (tapped || down >= 44 || (down >= 16 && v < -.4))) dest = 'map';
      else dest = sheetStop(hasMap ? d.list.slice(1) : d.list, hNow, v, tapped ? mode : null);
      go(dest, d.list, v);
    }
    // 손잡이: 포인터를 붙잡고 끈다
    grip.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || drag || !begin(e.clientY)) return;
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch (err) { /* 그대로 둔다 */ }
      drag.pointer = e.pointerId;
    });
    grip.addEventListener('pointermove', (e) => { if (drag && drag.pointer === e.pointerId) move(e.clientY); });
    const up = (e) => { if (drag && drag.pointer === e.pointerId) end(e.type === 'pointerup'); };
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
    // Enter, Space 또는 보조 기술의 누르기. 실제 포인터는 위에서 한 번만 처리한다.
    grip.addEventListener('click', (e) => {
      if (e.detail === 0 && !drag && !anim && begin(0)) end(true);
    });
    // 작은 창의 마우스와 펜도 제목과 설명에서 손잡이와 똑같이 끌 수 있다.
    const headline = '.screen-guest > .title, .screen-guest > .sub, .screen-guest > .eyebrow';
    scroll.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button > 0 || drag || scroll.scrollTop > 1 || !e.target.closest(headline) || !begin(e.clientY)) return;
      drag.pointer = e.pointerId;
      try { scroll.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ }
      e.preventDefault();
    });
    scroll.addEventListener('pointermove', (e) => { if (drag && drag.pointer === e.pointerId) move(e.clientY); });
    const release = (e) => { if (drag && drag.pointer === e.pointerId) end(false); };
    scroll.addEventListener('pointerup', release);
    scroll.addEventListener('pointercancel', release);
    // 판 안(목록과 아래 줄): 첫 움직임의 방향으로 판을 끌지 목록을 굴릴지 정한다
    let touch = null;
    panel.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || grip.contains(e.target) || !on() || e.target.closest('input,textarea,select,[contenteditable=true]')) {
        if (touch && touch.own) end(false);
        touch = null; return;
      }
      const t = e.touches[0];
      touch = { x: t.clientX, y: t.clientY, own: null, scroller: e.target.closest ? e.target.closest('.panel-scroll') : null };
      // 움직이는 판을 잡으면 그 자리에서 멈춘다
      if (anim) { stopAnim(); begin(t.clientY); touch.own = true; }
    }, { passive: true });
    panel.addEventListener('touchmove', (e) => {
      if (!touch) return;
      const t = e.touches[0];
      if (touch.own === null) {
        const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
        if (Math.abs(dy) < 4 && Math.abs(dx) < 4) return;
        if (Math.abs(dx) > Math.abs(dy)) { touch.own = false; return; }
        const top = !touch.scroller || touch.scroller.scrollTop <= 0;
        const full = mode === 'full' && !anim;
        touch.own = dy < 0 ? !full : top;
        if (touch.own && !begin(touch.y)) touch.own = false;
      }
      if (!touch.own) return;
      if (e.cancelable) e.preventDefault();
      move(t.clientY);
    }, { passive: false });
    const tEnd = () => { if (touch && touch.own) end(false); touch = null; };
    panel.addEventListener('touchend', tEnd);
    panel.addEventListener('touchcancel', tEnd);
    return {
      // 새 화면, 큰 QR 판, 화면 크기가 바뀌면 낮은 자리로 돌아간다
      reset() {
        if (drag) return;
        if (anim) { panel.removeEventListener('transitionend', anim.end); window.clearTimeout(anim.timer); }
        if (mode !== 'peek' || anim || panel.style.height) settled('peek');
      },
      // 옆 판이나 큰 QR 판이 되면 끌던 높이를 지운다
      fit() {
        if (!on() && (drag || mode !== 'peek' || anim || panel.style.height)) {
          drag = null; touch = null;
          this.reset();
        }
        syncGrip();
      },
      busy: () => !!drag || !!anim,
      mode: () => mode,
      // 판이 움직이는 동안 지도는 잡기 전의 자리를 그대로 쓴다
      rest: () => rest
    };
  }

  // 목록이 아래 버튼 줄 밑으로 더 이어지면 아래 가장자리를 흐리게 한다 (css의 data-more)
  function moreWatch(scroll) {
    const check = () => setAttr(scroll, 'data-more', scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight > 2 ? '' : null);
    scroll.addEventListener('scroll', check, { passive: true });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(check) : null;
    if (ro) ro.observe(scroll);
    let seen = null;
    return {
      check,
      watch(el) {
        if (ro && el !== seen) { if (seen) ro.unobserve(seen); seen = el; if (el) ro.observe(el); }
        check();
      }
    };
  }

  // 지도를 가리는 것: 위의 알약과, 휴대폰에서는 아래 판. 지도는 가려지지 않은 자리에 맞춘다
  function inset() {
    const out = { top: 0, right: 0, bottom: 0, left: 0 };
    if (!dom) return out;
    const box = dom.sceneHost.getBoundingClientRect();
    if (!box.height || !box.width) return out;
    const cap = dom.caption.getBoundingClientRect();
    if (cap.height > 0) out.top = Math.ceil(cap.bottom - box.top + 4);
    const p = dom.panel.getBoundingClientRect();
    const sheet = p.width > 0 && p.left < box.right - 2 && p.top > box.top - 1;
    // 판을 끝까지 올려도 지도는 화면의 아래 3/4까지만 비켜 준다. 끄는 동안에는 잡기 전의 자리 그대로다
    const motion = dom.sheetMotion;
    if (sheet) {
      const live = Math.max(0, Math.round(box.bottom - p.top));
      out.bottom = Math.min(live, Math.round(box.height * SHEET_HALF));
      if (motion && motion.busy() && motion.rest() != null) out.bottom = Math.min(Math.round(motion.rest()), Math.round(box.height * SHEET_HALF));
    }
    if (motion && motion.busy()) return out;
    const css = out.bottom + 'px';
    if (dom.stage.style.getPropertyValue('--sheet') !== css) dom.stage.style.setProperty('--sheet', css);
    return out;
  }

  // 아래 버튼 줄: 한 줄 상태, 큰 단추(처음 화면에는 옆에 둘째 단추) 또는 기다림 글
  function updateBar(state, view) {
    const d = dom;
    const b = screen.bar(state, view) || {};
    show(d.bar, !!(b.main || b.wait || b.status));
    show(d.status, !!b.status);
    if (b.status) {
      put(d.statusText, b.status.text);
      flag(d.status, 'is-on', !!b.status.on);
      const gk = (b.status.variants || []).join('|');
      if (gk !== d.ghostKey) {
        d.ghostKey = gk;
        d.ghosts.replaceChildren(...(b.status.variants || []).map((v) => ht('span', {}, v)));
      }
    }
    show(d.sideBtn, !!b.side);
    if (b.side) {
      flag(d.sideBtn, 'btn-soft', !b.side.quiet);
      flag(d.sideBtn, 'btn-plain', !!b.side.quiet);
      setText(d.sideBtn, b.side.text);
      sideRun = b.side.run;
      arm(d.sideBtn, b.side.text);
    } else sideRun = null;
    // 같은 무게의 다른 길이 하나 더 있을 때만 (꺼진 밤: 다음에, 보고서)
    show(d.moreBtn, !!b.more);
    if (b.more) setText(d.moreBtn, b.more.text);
    moreRun = b.more ? b.more.run : null;
    show(d.mainBtn, !!b.main);
    if (b.main) {
      setText(d.mainBtn, b.main.text);
      flag(d.mainBtn, 'btn-go', !!b.main.go);
      d.mainBtn.disabled = !!b.main.disabled;
      mainRun = b.main.run;
      arm(d.mainBtn, b.main.text);
    } else mainRun = null;
    show(d.wait, !!b.wait);
    put(d.wait, b.wait || '');
    flag(d.wait, 'is-alert', !!b.alert);
    show(d.note, !!b.note);
    put(d.note, b.note || '');
    if (A.noshow && A.noshow.bar) A.noshow.bar(d, b, state, view);
  }

  function update(state, view) {
    if (!dom) return false;
    lastState = state;
    lastView = view;
    const d = dom;
    const guestRoom = inGuestRoom(view);
    d.root.setAttribute('data-phase', state.phase);
    d.root.setAttribute('data-role', state.role);
    setAttr(d.root, 'data-room', guestRoom ? 'guest' : null);
    setAttr(d.root, 'data-other', view.other ? 'true' : null);

    // 머리줄. 방에 들어온 휴대폰에는 역할 바꾸기와 처음부터가 없다
    d.role.set(state.role);
    const incomplete = state.phase === 'condition' && !L().canAdvance(state);
    // 역할은 손님과 가게의 화면이 따로 있는 17시에, 그리고 사장님으로 시작한 밤의 결과에서 바꾼다
    show(d.role.el, !guestRoom && !view.together && !view.canPlace && (state.phase === 'pledge' || (state.phase === 'result' && view.owner && !view.play && !view.other)));
    show(d.restart, !guestRoom && !view.canPlace);
    show(d.together, !!view.canPlace);
    show(d.owner, !!view.canPlace);
    show(d.mapHere, !!view.canPlace);
    d.mapHere.disabled = !!view.locating;
    show(d.mapStation, !!view.canPlace && (view.strayed || !A.place.same(state.place, Object.assign({}, A.place.DEFAULT, { r: state.place.r }))));
    show(d.mapReset, !view.canPlace);
    const j = state.result;

    // 지도 위의 알약: 가상 가게 | 시각 | 할 일. 첫 화면에는 시각이 없고, 실제 기록에는 가상인 것이 없다
    const SC = T().scene;
    const report = state.phase === 'report';
    const realOnly = report && !state.result;
    const still = state.phase === 'pledge' && roomWaiting(roomOf(view));
    show(d.caption, !realOnly && !still);
    show(d.capText, !view.canPlace && !report);
    show(d.capDiv, !view.canPlace && !report);
    setText(d.capText, view.clock || '');
    const note = view.canPlace ? SC.pick(Object.values(L().counts(state)).reduce((a, b) => a + b, 0), L().judge(state).open.length) : state.phase === 'condition' ? SC.near : state.phase === 'pledge' ? SC.tap
      : view.play ? T().judge.title : j && j.lit ? SC.lit : SC.unlit;
    setText(d.capNote, note);

    // 시간표. 첫 화면에서는 넓은 화면에만 보인다(css). 바로 온 '성수의 실제 밤'에는 하룻밤의 단계가 없다
    show(d.timeline, !guestRoom && !realOnly);
    flag(d.timeline, 'is-first', !!view.canPlace);
    const order = T().timeline.map((t) => t.id);
    const at = order.indexOf(state.phase);
    d.stops.forEach((s, i) => {
      s.el.disabled = incomplete && s.id !== 'condition';
      setAttr(s.el, 'aria-current', i === at ? 'step' : null);
      flag(s.el, 'is-past', i < at);
      flag(s.el, 'is-now', i === at);
    });

    // 화면
    const key = screenKeyOf(state, view);
    let fresh = false;
    if (key !== screenKey) {
      if (screenKey) changedAt = now();
      if (screenKey === 'play') openedAt = changedAt;
      if (screen && screen.destroy) screen.destroy();
      screenKey = key;
      screen = builders[key](act, state, view);
      d.scroll.replaceChildren(screen.el);
      d.scroll.scrollTop = 0;
      if (d.sheetMotion) d.sheetMotion.reset();
      // 아주 작은 창에서는 문서가 스크롤한다. 새 화면은 맨 위에서 연다
      if (window.scrollY > 0) window.scrollTo(0, 0);
      fresh = true;
    }
    screen.update(state, view);
    updateBar(state, view);

    // 큰 QR 판은 가게의 17시 화면에서 방을 열고 있을 때만
    const room = roomOf(view);
    if (d.board.isOpen() && !(hosts(key) && room.mode === 'host' && room.svg)) d.board.close(false);
    d.board.update(state, view);
    if (d.sheetMotion) d.sheetMotion.fit();
    if (d.more) d.more.watch(screen.el);

    d.card.update(state, view);
    return fresh;
  }

  // 손님이 모이는 동안 수만 고친다. 포커스, 스크롤, 머리줄, 시간표, 시계는 건드리지 않는다
  function tick(state, view) {
    if (!dom || !screen || !state) return;
    lastState = state;
    lastView = view;
    if (screenKeyOf(state, view) !== screenKey) return;
    screen.update(state, view);
    updateBar(state, view);
    dom.board.update(state, view);
    dom.card.update(state, view);
  }

  // 화면이 바뀐 뒤 새 제목으로 포커스를 옮긴다
  function focusTitle() {
    if (!screen || !screen.title) return;
    const t = screen.title;
    if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    t.focus({ preventScroll: true });
  }

  function announce(t) {
    if (!dom) return;
    dom.announcer.textContent = '';
    window.setTimeout(() => { dom.announcer.textContent = t; }, 60);
  }

  // 역할만 바뀌면 포커스는 두고 새 제목을 읽어 준다
  function announceTitle() {
    if (screen && screen.title) announce(screen.title.textContent);
  }

  function setClock(t) { if (dom) setText(dom.capText, t); }

  // 보고서 안의 '실제 기록' 부분으로 내려간다
  function scrollToReal() {
    if (!dom) return;
    const hit = dom.scroll.querySelector('[data-real]');
    if (!hit) return;
    const box = dom.scroll.getBoundingClientRect();
    const dy = hit.getBoundingClientRect().top - box.top - 16;
    // 가상 부분이 없어 실제 기록이 이미 첫 화면 위쪽에 있으면 굴리지 않는다. 보고서 제목이 가려지지 않게 한다
    if (dy > box.height / 3) dom.scroll.scrollTop += dy;
    if (!hit.hasAttribute('tabindex')) hit.setAttribute('tabindex', '-1');
    hit.focus({ preventScroll: true });
  }

  // ---------- 큰 QR 판 ----------
  // 발표 때 방 전체가 보는 판. 넓은 화면에서는 패널 칸이 밤색 판이 되고, 휴대폰에서는 아래 버튼 줄 위를 다 덮는다
  const hosts = (key) => key === 'pledge-shop' || key === 'together';
  function openBoard(back) {
    if (!dom || !lastView) return;
    const room = roomOf(lastView);
    if (!(hosts(screenKey) && room.mode === 'host' && room.svg)) return;
    dom.board.open(back);
  }
  function buildBoard() {
    // 큰 QR 판은 together.js가 만든다 (두 숫자, 끊긴 상태, 새 안내지). 아래는 그 파일이 없을 때만 쓴다
    if (A.together && typeof A.together.board === 'function') return A.together.board({ root: () => dom && dom.root, last: () => [lastState, lastView], fallback: () => (screen && screen.qrBig) || null, guard: GUARD_MS, now });
    const s = T().shop;
    const titleId = nid('board');
    const title = h('h2', { class: 'board-title', id: titleId, tabindex: '-1', text: s.qrBigTitle });
    const close = h('button', { type: 'button', class: 'btn-text board-close' }, T().header.close);
    const img = h('div', { class: 'board-card' });
    const count = h('p', { class: 'board-count num' });
    const body = h('p', { class: 'board-body', role: 'status' });
    const print = h('button', { type: 'button', class: 'btn-text board-print', on: { click: () => window.print() } }, s.print);
    // 식당에 둘 안내지. 화면에는 없고 인쇄할 때만 이것만 나온다
    const P = s.poster;
    const sheet = h('div', { class: 'poster-qr' });
    const poster = h('div', { class: 'poster', 'aria-hidden': 'true' },
      h('p', { class: 'poster-mark' }, h('span', { class: 'poster-lights' }, [0, 1, 2, 3, 4].map(() => h('i'))), A.brand ? A.brand.name : ''),
      h('p', { class: 'poster-title', text: P.title }), h('p', { class: 'poster-body', text: P.body }), sheet,
      h('ol', { class: 'poster-steps' }, P.steps.map((x) => h('li', { text: x }))),
      h('p', { class: 'poster-free', text: P.free }), h('p', { class: 'poster-note', text: P.note }));
    const el = h('section', { class: 'board', 'aria-labelledby': titleId, hidden: true },
      h('div', { class: 'board-head' }, h('div', { class: 'board-words' }, title, body), h('div', { class: 'board-tools' }, print, close)),
      h('div', { class: 'board-qr' }, img),
      count, poster);
    let back = null;
    let svgKey = '';
    let openAt = -1e9;
    const api = {
      el,
      isOpen: () => !el.hidden,
      open(from) {
        back = from || null;
        el.hidden = false;
        openAt = now();
        setAttr(dom.root, 'data-board', 'open');
        if (lastState) api.update(lastState, lastView);
        title.focus({ preventScroll: true });
      },
      close(restore) {
        if (el.hidden) return;
        el.hidden = true;
        setAttr(dom.root, 'data-board', null);
        const to = back;
        back = null;
        if (restore && to && document.contains(to)) to.focus({ preventScroll: true });
        else if (restore && screen && screen.qrBig) screen.qrBig.focus({ preventScroll: true });
      },
      update(st, view) {
        if (el.hidden) return;
        const room = roomOf(view);
        if (room.svg && room.svg !== svgKey) {
          svgKey = room.svg;
          img.replaceChildren(svgNode(room.svg));
          sheet.replaceChildren(svgNode(room.svg));
        }
        const phones = Number.isInteger(room.phones) ? room.phones : 0;
        setText(count, s.qrCount(room.people > 0 ? room.people : 0, phones));
        put(body, room.status === 'lost' ? T().room.lost : s.qrBigBody);
      }
    };
    close.addEventListener('click', (e) => { if (e.detail && now() - openAt < GUARD_MS) return; api.close(true); });
    return api;
  }

  // ---------- 가게 카드 ----------
  function buildCard() {
    const c = T().card;
    const g = T().guest;
    const titleId = nid('card');
    const title = h('h2', { class: 'card-title', id: titleId, tabindex: '-1' });
    const close = h('button', { type: 'button', class: 'btn-text' }, T().header.close);
    close.addEventListener('click', (e) => { if (!blocked(close, e)) act.closeCard(true); });
    const cond = h('p', { class: 'card-cond' });
    const count = h('span', { class: 'row-count num' });
    const miss = h('span', { class: 'row-miss' });
    const people = peopleRow();
    const crowdV = h('output', { class: 'crowd-value num', 'aria-live': 'polite' });
    const less = h('button', { type: 'button', class: 'step-btn', 'aria-label': c.crowd + ' ' + c.less, on: { click: () => act.crowd(id, -1) } }, icon('minus'));
    const more = h('button', { type: 'button', class: 'step-btn', 'aria-label': c.crowd + ' ' + c.more, on: { click: () => act.crowd(id, 1) } }, icon('plus'));
    const crowdLab = nid('crowd');
    const crowd = h('div', { class: 'card-crowd', role: 'group', 'aria-labelledby': crowdLab },
      h('span', { class: 'crowd-label', id: crowdLab, text: c.crowd }),
      h('div', { class: 'step-btns' }, less, crowdV, more));
    const note = ht('p', { class: 'fine card-note' }, c.crowdNote);
    const crowdFold = fold(c.crowdTitle, [note, crowd], 'card-act');
    const going = h('span', { class: 'card-going' });
    const go = h('button', { type: 'button', class: 'btn btn-row' });
    go.addEventListener('click', (e) => { if (goRun && !blocked(go, e)) goRun(); });
    // 친구에게 알리기 (A12): 이 카드의 가게에 예약했고, 규칙으로 보아 몇 명만 더 오면 열 때만 보인다
    const share = A.search && typeof A.search.shareButton === 'function' ? A.search.shareButton() : null;
    // 가게까지의 방향과 거리 (FACTS_ADD A19, js/way.js)
    const way = A.way && typeof A.way.cardLine === 'function' ? A.way.cardLine() : null;
    const el = h('div', { class: 'card', role: 'dialog', 'aria-labelledby': titleId, hidden: true },
      h('div', { class: 'card-head' }, h('div', { class: 'card-name' }, title, going), close),
      people.el, h('p', { class: 'row-meter' }, count, miss), way ? way.el : null,
      cond, go, share ? share.el : null, crowdFold);
    // 키보드 포커스가 카드 밖으로 나가면 닫는다 (카드 밑에 가려진 곳에 포커스가 숨지 않게)
    el.addEventListener('focusout', (e) => {
      const to = e.relatedTarget;
      if (!el.hidden && to && !el.contains(to)) act.closeCard(false);
    });
    let id = null;
    let back = null;
    let goRun = null;
    let goingKey = '';

    // 넓은 화면(그림 옆에 패널): 가게에서 가장 먼 그림의 모서리. 좁은 화면: 그림 바로 아래부터 끝까지 덮는 판
    function place() {
      if (!dom) return;
      const sr = dom.stage.getBoundingClientRect();
      const pr = dom.panel.getBoundingClientRect();
      const side = sr.width > 0 && pr.width > 0 && pr.left >= sr.right - 2;
      if (!side) {
        setAttr(el, 'data-place', 'sheet');
        // 아래 판을 그대로 덮는다. 지도는 그만큼 남는다
        el.style.setProperty('--sheet-top', Math.max(0, Math.round(pr.top)) + 'px');
        el.style.setProperty('--sheet-left', '0px');
        return;
      }
      // 그림이 좁아 카드가 가게를 가리게 되면(가로로 든 휴대폰, 1024 폭) 카드가 패널 칸을 덮는다. 그림은 비워 둔다
      if (sr.width < 760) {
        setAttr(el, 'data-place', 'sheet');
        el.style.setProperty('--sheet-top', Math.max(0, Math.round(pr.top)) + 'px');
        el.style.setProperty('--sheet-left', Math.max(0, Math.round(pr.left)) + 'px');
        return;
      }
      let cx = sr.width / 2;
      let cy = sr.height;
      const shop = id ? dom.sceneHost.querySelector('.pin-shop[data-id="' + id + '"]') : null;
      if (shop) {
        const r = shop.getBoundingClientRect();
        if (r.width > 0) { cx = r.left + r.width / 2 - sr.left; cy = r.top + r.height / 2 - sr.top; }
      }
      const corner = (cy < sr.height / 2 ? 'b' : 't') + (cx < sr.width / 2 ? 'r' : 'l');
      setAttr(el, 'data-place', corner);
      el.style.setProperty('--card-top', Math.max(16, inset().top + 8) + 'px');
    }

    function fill(state, view) {
      const shop = L().shopOf(state, id);
      if (!shop) return;
      const n = countOf(state, view, id);
      const label = L().label(shop);
      const short = shortMap(state, view)[id] || 0;
      setText(title, label);
      setText(cond, T().shop.condition(shop.k, shop.m));
      if (way) way.set(id, state, view);
      setText(count, g.count(n, shop.m));
      setText(miss, stateText(n, shop.m, short, readyIn(state, view, id)));
      flag(miss, 'is-short', n >= shop.m && short > 0);
      people.set(Math.min(n, shop.m), shop.m);
      // 손님이 모이는 동안에는 위의 예약 수와 같은 순간의 가상 손님 수를 보인다 (예약 수에서 직접 누른 예약을 뺀 값)
      const real = Object.keys(state.pledges).filter((v) => state.pledges[v] === id).length;
      setText(crowdV, String(view && view.counts ? Math.max(0, n - real) : shop.crowd));
      setAttr(less, 'aria-disabled', shop.crowd <= 0 ? 'true' : null);
      setAttr(more, 'aria-disabled', shop.crowd >= L().CROWD_MAX ? 'true' : null);
      const guestRoom = inGuestRoom(view);
      show(crowdFold, !guestRoom);
      const guest = state.role === 'guest';
      show(go, guest);
      if (!guest && goingKey) { goingKey = ''; going.replaceChildren(); }
      if (guest) {
        const mineAt = state.pledges[view.visitor];
        const kind = mineAt === id ? 'cancel' : mineAt ? 'move' : 'go';
        setText(go, { cancel: g.cancel, move: g.move, go: g.go }[kind]);
        flag(go, 'btn-go', kind === 'go');
        flag(go, 'btn-soft', kind === 'move');
        flag(go, 'btn-quiet', kind === 'cancel');
        setAttr(go, 'aria-label', label + ' ' + { cancel: g.cancel, move: g.move, go: g.go }[kind]);
        arm(go, id + kind);
        const off = guestRoom && roomOf(view).status !== 'open';
        setAttr(go, 'aria-disabled', off ? 'true' : null);
        goRun = off ? null : kind === 'cancel' ? act.cancel : () => act.pledge(id);
        if (kind !== goingKey) {
          goingKey = kind;
          going.replaceChildren(...(kind === 'cancel' ? [lightMark(g.going)] : []));
        }
      }
      if (share) {
        const rows = guest && A.alley && typeof A.alley.recommend === 'function' ? A.alley.recommend(state, view.visitor).filter((d) => d.id === id) : [];
        share.set(rows.length ? A.search.shareTarget(state, rows, '') : null);
      }
    }
    return {
      el,
      isOpen: () => !el.hidden,
      isSheet: () => !el.hidden && el.getAttribute('data-place') === 'sheet',
      open(shopId, returnTo) {
        id = shopId;
        back = returnTo || null;
        el.hidden = false;
        arm(close, 'open' + shopId);
        // 가게 역할의 카드에서 할 수 있는 일은 이것뿐이라 펴 둔다
        crowdFold.open = !!lastState && lastState.role === 'shop';
        if (lastState) fill(lastState, lastView);
        place();
        title.focus({ preventScroll: true });
      },
      close(restore) {
        if (el.hidden) return;
        el.hidden = true;
        // 카드가 사라진 자리의 목록 단추가 두 번째 누름을 받지 않게 한다
        changedAt = now();
        if (restore && back && document.contains(back)) back.focus({ preventScroll: true });
        back = null;
        id = null;
      },
      update(state, view) {
        if (el.hidden) return;
        fill(state, view);
        place();
      },
      get id() { return id; }
    };
  }

  // ---------- 데이터 출처 창 ----------
  // <dialog>를 모르는 옛 브라우저(iOS 15.3까지)에서도 창을 열고 닫는다
  function raise(el) {
    if (typeof el.showModal === 'function') el.showModal();
    else { document.body.append(el); el.setAttribute('open', ''); }
  }
  function shut(el) {
    if (typeof el.close === 'function') { el.close(); return; }
    el.removeAttribute('open');
    el.dispatchEvent(new Event('close'));
  }

  function buildSheet() {
    const titleId = nid('sheet');
    const body = h('div', { class: 'sheet-body' });
    const close = h('button', { type: 'button', class: 'btn-text' }, T().header.close);
    const el = h('dialog', { class: 'sheet', 'aria-labelledby': titleId },
      h('div', { class: 'sheet-head' }, h('h2', { class: 'h2', id: titleId, text: T().sources.title }), close),
      body);
    // 열자마자 같은 자리를 한 번 더 누른 포인터(두 번 누름)로는 닫지 않는다
    let openAt = -1e9;
    const early = (e) => e && e.detail && now() - openAt < GUARD_MS;
    close.addEventListener('click', (e) => { if (!early(e)) shut(el); });
    // 바깥(배경)을 누르면 닫는다
    el.addEventListener('click', (e) => { if (e.target === el && !early(e)) shut(el); });
    let drawn = false;
    function fallback() {
      const s = A.sources;
      if (!s) return [];
      return [h('p', { class: 'fine', text: T().sources.intro }),
        h('ul', { class: 'src-list' }, s.open.map((x) => h('li', { class: 'src' },
          h('p', { class: 'src-name', text: x.name + ' (' + x.id + ')' }),
          x.period ? h('p', { class: 'fine', text: T().sources.period + ' · ' + x.period }) : null,
          h('p', { class: 'fine', text: T().sources.used + ' · ' + x.used })))),
        h('h3', { class: 'h3', text: T().sources.otherTitle }),
        h('ul', { class: 'src-list' }, s.other.map((x) => h('li', { class: 'src' }, h('p', { class: 'src-name', text: x.name }), h('p', { class: 'fine', text: T().sources.used + ' · ' + x.used }))))];
    }
    return {
      el,
      open(opener) {
        if (!drawn) {
          drawn = true;
          let ok = false;
          if (A.sourcesView && typeof A.sourcesView.render === 'function') {
            try { A.sourcesView.render(body); ok = true; } catch (e) { ok = false; }
          }
          if (!ok) body.replaceChildren(...fallback());
        }
        if (el.open) return;
        const back = opener || document.activeElement;
        el.addEventListener('close', () => { if (back && document.contains(back)) back.focus({ preventScroll: true }); }, { once: true });
        openAt = now();
        raise(el);
        body.scrollTop = 0;
      }
    };
  }

  // 화면을 나누어 맡은 파일(guest, together, range, effect, about, buyer)이 함께 쓰는 도구
  A.dom = { h, ht, put, show, setText, flag, tag, icon, mark: logoMark, fold, head, radios, stepper, nid, raise, shut, bar: meterBar, svg: svgNode, lightMark, arm, blocked, stateText,
    roomOf, roomWaiting, roomReady, roomNews, roomLineText, meterOf: meterBarOf };
  A.ui = {
    init, update, tick, focusTitle, announce, announceTitle, setClock, scrollToReal, inset,
    resetPanel() {
      if (!dom) return;
      if (dom.sheetMotion) dom.sheetMotion.reset();
      dom.scroll.scrollTop = 0;
      if (window.scrollY > 0) window.scrollTo(0, 0);
    },
    openCard(id, back) { if (dom) { dom.card.open(id, back); } },
    closeCard(restore) { if (dom) dom.card.close(restore); },
    cardId() { return dom ? dom.card.id : null; },
    openSources(opener) { if (dom) dom.sheet.open(opener); },
    openBoard() { if (dom) dom.board.open(null); },
    screenKey: () => screenKey,
    sheetStop
  };
  if (typeof module !== 'undefined') module.exports = A.ui;
})(globalThis.Alley = globalThis.Alley || {});
