// 손님 첫 화면의 찾기와 친구에게 알리기.
// 순서 규칙(FACTS_RULES A12): 점수 = n/(n+20) x r + 20/(n+20) x m. n은 그 가게의 후기 수, r은 별점, m은 목록에 있는 가게 전체의 별점 평균.
// 점수가 높은 가게가 먼저다. 점수가 같으면 후기가 많은 가게, 그다음 조건까지 덜 모자란 가게가 먼저다.
// 후기 수와 별점은 가상 가게의 시연 값이다(js/place.js). 화면에는 '가상'이라는 말과 함께만 나온다.
(function (A) {
  const T = () => A.copy;
  const PRIOR = 20;
  const EPS = 1e-9;
  const MAX_LEN = 40;

  // ---------- 순서 (화면 없이 쓰는 함수) ----------
  // 띄어쓰기, 대소문자, 태그의 # 은 보지 않는다
  const norm = (s) => String(s === null || s === undefined ? '' : s).toLowerCase().replace(/[\s#]+/g, '');
  // 사람이 적은 말: 앞뒤 빈칸을 떼고 빈칸을 하나로, 너무 길면 자른다
  const clean = (w) => (typeof w === 'string' ? w.replace(/\s+/g, ' ').trim().slice(0, MAX_LEN) : '');
  const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
  const usable = (s) => !!s && typeof s === 'object' && typeof s.id === 'string' && isNum(s.reviews) && s.reviews >= 0 && isNum(s.rating);

  // ---------- 태그 (FACTS_RULES A15) ----------
  // 추천하는 여섯 태그. 화면의 글은 # 을 붙인 그대로다 (#디카페인)
  const TAGS = () => ((T() && T().search && T().search.words) || []);
  // 적은 말이 여섯 태그 가운데 하나이면 그 태그(# 을 붙인 글), 아니면 ''. # 이 있든 없든, 띄어 썼든 같다
  function tagOf(word) {
    const w = norm(clean(word));
    if (!w) return '';
    return TAGS().find((t) => norm(t) === w) || '';
  }
  const tagsOf = (shop) => (shop && Array.isArray(shop.tags) ? shop.tags : []);
  // 줄에 보일 태그: 많아야 세 개, 맞은 태그가 맨 앞. [{ text: '#디카페인', hit: true }, ...]
  // 태그가 아닌 말이 태그의 일부이면(혼자 → #혼자작업, 디저트 → #심야디저트) 그 태그도 맞은 태그로 보인다
  function tagLine(shop, word) {
    const want = norm(tagOf(word));
    const part = want ? '' : norm(clean(word));
    const on = (t) => (want ? norm(t) === want : !!part && norm(t).indexOf(part) >= 0);
    const list = tagsOf(shop).map((t) => ({ text: '#' + String(t).replace(/^#/, ''), hit: on(t) }));
    return list.filter((t) => t.hit).concat(list.filter((t) => !t.hit)).slice(0, 3);
  }

  // 태그를 고르거나 적었으면 그 태그를 가진 가게만 맞는다.
  // 그 밖의 말은 가게 이름, 업종, 찾는 말, 태그 가운데 하나에 들어 있으면 맞는다.
  // 통째로 맞지 않으면, 빈칸으로 나뉜 말이 저마다 어디엔가 들어 있을 때 맞는다 ('조용한 커피')
  function hit(shop, word) {
    const tag = norm(tagOf(word));
    if (tag) return tagsOf(shop).some((t) => norm(t) === tag);
    const fields = [shop.name, shop.kind].concat(Array.isArray(shop.words) ? shop.words : [], tagsOf(shop)).map(norm).filter(Boolean);
    const whole = norm(word);
    if (!whole) return false;
    if (fields.some((f) => f.indexOf(whole) >= 0)) return true;
    const parts = clean(word).split(' ').map(norm).filter(Boolean);
    return parts.length > 1 && parts.every((p) => fields.some((f) => f.indexOf(p) >= 0));
  }

  const score = (n, r, m) => (n / (n + PRIOR)) * r + (PRIOR / (n + PRIOR)) * m;
  const mean = (list) => (list.length ? list.reduce((a, s) => a + s.rating, 0) / list.length : 0);
  const gap = (s) => (isNum(s.missing) ? s.missing : Infinity);

  // shops: [{ id, name, kind, words, reviews, rating, missing }]. 빈 말이면 null, 맞는 가게가 없으면 []
  function rank(shops, word) {
    if (!norm(clean(word))) return null;
    const list = (Array.isArray(shops) ? shops : []).filter(usable);
    const m = mean(list);
    return list.filter((s) => hit(s, word))
      .map((s) => ({ s, v: score(s.reviews, s.rating, m) }))
      .sort((a, b) => (Math.abs(b.v - a.v) > EPS ? b.v - a.v : 0) || b.s.reviews - a.s.reviews || gap(a.s) - gap(b.s) || (a.s.id < b.s.id ? -1 : a.s.id > b.s.id ? 1 : 0))
      .map((x) => x.s);
  }

  // 손님 목록의 줄(A.alley.recommend)에 이름, 업종, 후기, 별점, 찾는 말을 붙인다
  function entries(rows) {
    const trades = (A.suggest && A.suggest.TRADES) || {};
    return (rows || []).map((d) => {
      const r = A.place && typeof A.place.reviews === 'function' ? A.place.reviews(d.id) : null;
      return Object.assign({}, d, {
        name: d.label, kind: trades[d.trade] ? trades[d.trade].name : '',
        reviews: r ? r.n : null, rating: r ? r.r : null, words: r ? r.words : [], tags: r && r.tags ? r.tags : []
      });
    });
  }

  // ---------- 지금 찾는 말 ----------
  // 지도와 다른 부분이 묻는다: 찾는 말이 없으면 null, 있으면 맞는 가게의 id를 순서대로
  let live = null;
  const on = (view) => !!(view && view.canPlace && clean(view.word));
  function sync(state, view) {
    live = null;
    if (!on(view) || !A.alley) return;
    try {
      const r = rank(entries(A.alley.recommend(state, view.visitor)), view.word);
      live = r ? r.map((s) => s.id) : null;
    } catch (e) { live = null; }
  }
  const matches = () => (live ? live.slice() : null);

  // ---------- 몇 명만 더 오면 여는가 ----------
  // 이 가게에 예약이 n명(1~3) 더 있으면 판정에서 이 가게가 열리는 가장 작은 n. 없으면 0.
  // 친구에게 보내는 말('1명만 더 예약하면 늦게 열어요')은 이 값이 있을 때만 쓴다
  function needFor(state, id) {
    if (!A.alley || !state || state.phase !== 'pledge') return 0;
    // 지금도 열리는 가게에는 '몇 명만 더'라고 쓰지 않는다
    if (A.alley.judge(state).open.indexOf(id) >= 0) return 0;
    for (let n = 1; n <= 3; n += 1) {
      const next = A.alley.addCrowd(state, id, n);
      if (next === state) return 0;
      if (A.alley.judge(next).open.indexOf(id) >= 0) return n;
    }
    return 0;
  }
  // 화면 한 곳에 단추는 하나. 내 예약이 있는 가게가 모자라면 그 가게, 아니면 보이는 목록에서 처음으로 1~3명 모자란 가게.
  // 찾는 말도 예약도 없는 첫 화면에는 두지 않는다 (첫 화면은 그대로)
  function shareTarget(state, rows, word) {
    const mine = (rows || []).find((d) => d.mine);
    if (mine) {
      const n = needFor(state, mine.id);
      if (n) return { id: mine.id, label: mine.label, n };
    }
    if (!clean(word) && !mine) return null;
    for (const d of rows || []) {
      if (d.mine) continue;
      const n = needFor(state, d.id);
      if (n) return { id: d.id, label: d.label, n };
    }
    return null;
  }

  // ---------- 보내기 ----------
  // 주소는 지금 페이지 그대로다. 아무것도 붙이지 않는다 (방에 들어온 휴대폰이면 # 뒤의 방 코드도 그대로라 친구가 같은 골목에 들어온다)
  function address() {
    try { return String(window.location.href); } catch (e) { return ''; }
  }
  function copyText(text) {
    const old = () => {
      try {
        const t = document.createElement('textarea');
        t.value = text;
        t.setAttribute('readonly', '');
        t.style.position = 'fixed';
        t.style.opacity = '0';
        document.body.appendChild(t);
        t.select();
        const ok = document.execCommand('copy');
        t.remove();
        return ok;
      } catch (e) { return false; }
    };
    const c = window.navigator && window.navigator.clipboard;
    if (c && typeof c.writeText === 'function') return c.writeText(text).then(() => true, old);
    return Promise.resolve(old());
  }
  // 휴대폰처럼 손가락으로 쓰는 기기에 공유 창이 있으면 그 창을 연다. 노트북에서는 무대 화면 위로 시스템 창이 뜨지 않게 주소를 복사한다
  function send(label, n) {
    const text = T().share.message(label, n);
    const url = address();
    const nav = window.navigator || {};
    const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    if (touch && typeof nav.share === 'function') {
      return nav.share({ text, url }).then(() => 'shared', (e) => (e && e.name === 'AbortError' ? 'cancel' : copyText(text + '\n' + url).then((ok) => (ok ? 'copied' : 'failed'))));
    }
    return copyText(text + '\n' + url).then((ok) => (ok ? 'copied' : 'failed'));
  }

  // ---------- 휴대폰의 아래 판이 멈출 깨끗한 자리 ----------
  // 판의 맨 위에 반 줄이 잘린 글이 남지 않는 스크롤 자리들(작은 것부터): 찾는 칸, 태그 줄, 결과 위의 한 줄이 판의 맨 위에 오는 자리.
  // 맨 위의 여백은 판의 보통 위 여백(padding-top)이되, 바로 위의 것이 반쯤 보이지 않게 그 사이 간격보다 크지 않게 한다.
  // 마지막 자리는 결과 위의 한 줄을 4px에 두는 자리다(320 x 568에서 첫 가게의 단추를 판 안에 넣던 자리)
  function stops(box, screen) {
    if (!box || !screen || typeof window.getComputedStyle !== 'function') return [];
    const b = box.getBoundingClientRect();
    const gap = parseFloat(window.getComputedStyle(box).paddingTop) || 0;
    const top = (x) => x.getBoundingClientRect().top - b.top + box.scrollTop;
    const bottom = (x) => x.getBoundingClientRect().bottom - b.top + box.scrollTop;
    const shown = (x) => !!x && !x.hidden && x.getClientRects().length > 0;
    const before = (x) => { let p = x.previousElementSibling; while (p && !shown(p)) p = p.previousElementSibling; return p; };
    const at = (x) => { const p = before(x); return top(x) - (p ? Math.min(gap, Math.max(0, top(x) - bottom(p))) : gap); };
    const field = screen.querySelector('.search');
    const chips = field && field.querySelector('.search-chips');
    const head = screen.querySelector('.search-head');
    const out = [];
    if (shown(field)) out.push(at(field));
    if (shown(chips)) out.push(at(chips));
    if (shown(head)) out.push(at(head), top(head) - 4);
    return out.map((y) => Math.round(Math.max(0, y))).filter((y, i, a) => y > 0 && a.indexOf(y) === i).sort((x, y) => x - y);
  }
  // 예약한 뒤처럼 판 위쪽의 글이 줄거나 늘어 판이 잘린 자리에 멈췄으면, 누른 단추(keep)가 판 안에 남는 가장 가까운 깨끗한 자리로 옮긴다.
  // 목록까지 내려가 있으면 건드리지 않는다. 바로 옮긴다(부드럽게 움직이지 않는다)
  function settle(box, keep) {
    const screen = box && box.querySelector('.screen-guest');
    if (!screen || !keep || !document.contains(keep)) return;
    if (!(window.matchMedia && window.matchMedia('(max-width: 599.98px)').matches)) return;
    const cur = box.scrollTop;
    const at = [0].concat(stops(box, screen));
    if (cur <= 1 || cur > at[at.length - 1] + 1 || at.some((y) => Math.abs(y - cur) <= 1)) return;
    const b = box.getBoundingClientRect();
    const k = keep.getBoundingClientRect();
    const down = at.filter((y) => y > cur && k.top - (y - cur) >= b.top);
    const up = at.filter((y) => y < cur && k.bottom + (cur - y) <= b.bottom).reverse();
    const to = down.length ? down[0] : up.length ? up[0] : null;
    if (to !== null) box.scrollTop = to;
  }

  // ---------- 화면 부품 ----------
  // 찾는 칸, 지우기, 추천하는 말 네 개. act.search(말)이 앱을 다시 그린다
  function field(act) {
    const { h, icon, nid } = A.dom;
    const c = T().search;
    const id = nid ? nid('search') : 'search-' + Math.random().toString(36).slice(2);
    const input = h('input', {
      id, type: 'search', class: 'search-input', 'data-k': 'search-input', placeholder: c.placeholder,
      'aria-label': c.label, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', maxlength: String(MAX_LEN)
    });
    const clear = h('button', { type: 'button', class: 'search-clear', 'data-k': 'search-clear', 'aria-label': c.clear, hidden: true }, icon('close'));
    const box = h('div', { class: 'search-box' }, h('span', { class: 'search-glyph', 'aria-hidden': 'true' }, icon('find')), input, clear);
    const chips = c.words.map((w) => h('button', { type: 'button', class: 'search-chip', 'data-k': 'search-chip', 'aria-pressed': 'false', text: w }));
    const row = h('div', { class: 'search-chips', role: 'group', 'aria-label': c.chips }, chips);
    const el = h('div', { class: 'search', role: 'search' }, box, row);
    let word = '';
    const tell = (w) => { if (act && typeof act.search === 'function') act.search(w); };

    // 휴대폰의 아래 판: 추천하는 말을 누르거나 Enter로 자판을 닫으면, 첫 결과의 단추가 판 안에 들어오도록 판의 글을 올린다.
    // 추천하는 말의 줄은 판 위에 남긴다. 넓은 화면(무대, 노트북)에서는 아무것도 움직이지 않는다
    const media = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
    function reveal() {
      const run = () => {
        const box = el.closest('.panel-scroll');
        const screen = el.parentElement;
        if (!box || !screen || el.hidden || !media('(max-width: 599.98px)')) return;
        const target = screen.querySelector('.rows:not([hidden]) .row > .btn-row') || screen.querySelector('.search-head:not([hidden])');
        if (!target) return;
        const b = box.getBoundingClientRect();
        const need = target.getBoundingClientRect().bottom + 8 - b.bottom;
        if (need <= 0) return;
        // 판의 글은 깨끗한 자리에서만 멈춘다: 찾는 칸이 판의 맨 위(보통의 위 여백)에 오는 자리가 먼저다.
        // 그래도 첫 가게의 단추가 판 밖이면(320 x 568) 태그 줄, 결과 위의 한 줄 순서로 맨 위에 둔다. 반 줄이 잘린 글은 위에 남지 않는다
        const at = stops(box, screen);
        const want = box.scrollTop + need;
        const to = at.find((y) => y >= want - 1);
        const by = (to === undefined ? at[at.length - 1] : to) - box.scrollTop;
        if (!(by > 0)) return;
        box.scrollBy({ top: by, behavior: media('(prefers-reduced-motion: reduce)') ? 'auto' : 'smooth' });
      };
      if (window.requestAnimationFrame) window.requestAnimationFrame(run); else run();
    }

    // 한 글자씩 적는 대로 바로 거른다. 한글을 조합하는 중에도 그대로 둔다
    input.addEventListener('input', () => tell(input.value));
    input.addEventListener('keydown', (e) => {
      // Enter는 자판만 닫는다. 따로 보내는 단추는 없다
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); if (clean(input.value)) reveal(); }
      // Escape는 칸의 글만 지우고 다른 일은 하지 않는다. 문서의 Escape(ui.js)가 휴대폰의 판을 내리지 않게 여기서 멈춘다
      else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (input.value) { input.value = ''; tell(''); }
      }
    });
    clear.addEventListener('click', () => {
      input.value = '';
      tell('');
      input.focus({ preventScroll: true });
    });
    // 태그를 누르면 칸에 포커스가 남지 않는다. 발표 화면(?present=1)의 숫자 키가 칸에 글로 들어가지 않고 장면을 바꾸게 한다
    chips.forEach((b) => b.addEventListener('click', () => {
      const w = b.textContent;
      const next = tagOf(word) === w ? '' : w;
      if (document.activeElement === input) input.blur();
      input.value = next;
      tell(next);
      if (next) reveal();
    }));

    return {
      el, input,
      set(w) {
        word = typeof w === 'string' ? w : '';
        // 적고 있는 칸은 건드리지 않는다 (조합 중인 한글이 깨지지 않게). 처음부터나 칩으로 바뀐 말만 칸에 넣는다
        if (document.activeElement !== input && input.value !== word) input.value = word;
        const has = !!word;
        if (clear.hidden === has) clear.hidden = !has;
        // 태그를 # 없이 적어도(디카페인) 그 태그가 눌린 것으로 보인다
        const on = tagOf(word);
        chips.forEach((b) => {
          const v = String(on === b.textContent);
          if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v);
        });
      }
    };
  }

  // 결과 위의 한 줄, 가상이라는 말, 순서를 설명하는 접힌 글
  function head() {
    const { h, put, show, fold, ht } = A.dom;
    const c = T().search;
    const line = h('p', { class: 'search-order', 'data-k': 'search-order', role: 'status' });
    const tag = h('p', { class: 'tag search-virtual', text: c.virtual });
    const el = h('div', { class: 'search-head', hidden: true }, line, tag);
    const rule = fold(c.ruleTitle, [ht('p', { class: 'fine' }, c.rule)], 'search-rule');
    rule.hidden = true;
    return {
      el, rule,
      set(word, n) {
        const w = clean(word);
        show(el, !!w);
        show(rule, !!w && n > 0);
        if (!w) { put(line, ''); return; }
        // 태그이면 # 을 붙인 태그를 따옴표 안에 쓴다 (‘#디카페인’에 맞는 가게 3곳 …)
        put(line, n > 0 ? c.order(tagOf(w) || w, n) : c.none);
        show(tag, n > 0);
      }
    };
  }

  // 후기 수와 별점 한 줄 (목록의 줄 안)
  function reviewLine(d) {
    return T().search.review(d.reviews, d.rating);
  }

  // 친구에게 알리기 단추와 복사했다는 한 줄. 화면 한 곳에 하나만 만든다
  function shareButton() {
    const { h, show, setText } = A.dom;
    const c = T().share;
    // 줄의 예약 단추(.btn-row)와 다른 클래스다. .row[data-shop=A] .btn-row가 이 단추를 잡지 않게 한다
    const btn = h('button', { type: 'button', class: 'btn btn-share', 'data-k': 'share', text: c.button });
    const note = h('p', { class: 'share-note', role: 'status' });
    const el = h('div', { class: 'share', hidden: true }, btn, note);
    let target = null;
    let timer = 0;
    btn.addEventListener('click', () => {
      if (!target) return;
      const t = target;
      send(t.label, t.n).then((how) => {
        window.clearTimeout(timer);
        if (how === 'copied') setText(note, c.copied);
        else if (how === 'failed') setText(note, address());
        else setText(note, '');
        timer = window.setTimeout(() => setText(note, ''), 4000);
      });
    });
    return {
      el, btn,
      set(t) {
        target = t || null;
        show(el, !!target);
        if (target) btn.setAttribute('aria-label', c.button + ', ' + target.label);
        else { window.clearTimeout(timer); setText(note, ''); }
      }
    };
  }

  // 줄 안의 태그 한 줄. 넘치면 줄을 바꾸지 않고 마지막 태그를 뺀다 (css/search.css의 .row-tags)
  function tagRow() {
    const { h } = A.dom;
    const el = h('p', { class: 'row-tags', hidden: true });
    let key = '';
    return {
      el,
      set(shop, word) {
        const list = word ? tagLine(shop, word) : [];
        const next = list.map((t) => (t.hit ? '1' : '0') + t.text).join('|');
        if (next !== key) {
          key = next;
          el.replaceChildren(...list.map((t) => h('span', { class: t.hit ? 'row-tag is-hit' : 'row-tag', text: t.text })));
        }
        const want = list.length > 0;
        if (el.hidden === want) el.hidden = !want;
      }
    };
  }

  A.search = { PRIOR, norm, clean, tagOf, tagLine, hit, score, rank, entries, sync, matches, needFor, shareTarget, address, send, field, head, reviewLine, tagRow, shareButton, settle };
  if (typeof module !== 'undefined') module.exports = A.search;
})(globalThis.Alley = globalThis.Alley || {});
