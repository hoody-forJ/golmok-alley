// noshow: 노쇼 막기 (FACTS_ADD A16).
// 1 규칙 창: 손님의 큰 단추 아래와 사장님의 16시 조건에 '노쇼 막는 규칙' 단추. 휴대폰은 아래에서, 넓은 화면은 작은 창.
// 2 예약금: 사장님이 16시 조건에서 고른다(없음이 기본). 고르면 손님 쪽 그 가게의 줄, 큰 단추, 큰 단추 아래 한 줄에 보인다.
//   예약금은 이 기기의 이 저녁에만 남고, 돈 계산, 판정, 보고서의 어떤 수에도 들어가지 않는다.
// 3 결과 뒤 '안 온 것으로 해 보기': 알림을 한 번 보여 줄 뿐 어떤 수도 바꾸지 않는다. 발표 주소(?present=1)에서는 숨는다.
(function (A) {
  'use strict';
  const N = () => A.copy.noshow;

  // ---------- 값 (화면 없이도 시험한다) ----------
  const deposits = {};
  let tries = 0;

  function setDeposit(id, won) {
    const n = Number(won);
    if (!id || N().amounts.indexOf(n) < 0) return false;
    if (n) deposits[id] = n; else delete deposits[id];
    return true;
  }
  const depositOf = (id) => deposits[id] || 0;
  // 큰 단추: 예약금이 없으면 원래 글 그대로
  const goText = (base, won) => (won ? N().goTo(base, N().won(won)) : base);
  // 큰 단추 아래 한 줄: 예약금이 없으면 원래 글 그대로
  const noteText = (base, won) => (won ? N().note(N().won(won)) : base);
  // 안 온 것으로 해 보기: 0 → 1(알림만) → 2(14일). 더 눌러도 2
  const nextTry = (n) => Math.min(2, (n | 0) + 1);
  const tryLine = (n) => (n >= 2 ? N().second : n === 1 ? N().first : '');
  function reset() { Object.keys(deposits).forEach((k) => delete deposits[k]); tries = 0; }

  // ---------- 화면 ----------
  const staging = () => !!(A.present && typeof location !== 'undefined' && A.present.on(location.search));
  const reduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const pilot = (s) => !!s && s.id === 'A' && s.trade === 'cafe' && depositOf(s.id) === 3000;
  function quote(off) {
    if (off !== 500 && off !== 1000) throw new RangeError();
    return { less: 3000 + off, bill: 16000 - off, total: 19000 - off };
  }
  function preview() {
    const { h, radios, setText } = A.dom;
    const n = N();
    const sum = h('strong', { class: 'num', role: 'status' });
    const less = h('p', { class: 'fine' });
    const options = radios({kind: 'seg seg-fill', label: n.comparison,
      options: [500,1000].map((value,i) => ({value,text:n.choices[i]})), onChange: select});
    function select(v) {
      const q = quote(v);
      options.set(v);
      setText(sum, n.summary(n.won(q.bill), n.won(q.total)));
      setText(less, n.less(n.won(q.less)));
    }
    select(500);
    return { reset: () => select(500), el: h('section', {class:'ns-pilot'},
      h('h3',{class:'ns-group-title',text:n.pilot}), h('p',{text:n.price}),
      h('p',{class:'fine',text:n.comparison}), options.el, sum, less,
      h('p',{text:n.terms}), h('p',{class:'fine',text:n.other})) };
  }

  // 규칙 창: 한 번만 만든다
  let sheet = null;
  function buildSheet() {
    const { h, nid, shut } = A.dom;
    const n = N();
    const id = nid('noshow');
    const close = h('button', { type: 'button', class: 'btn-text', 'data-k': 'noshow-close' }, n.close);
    const sample = preview();
    const groups = n.groups.map((g, i) => h('section', { class: 'ns-group', 'aria-labelledby': id + '-g' + i },
      h('h3', { class: 'ns-group-title', id: id + '-g' + i }, h('span', { class: 'ns-num num', 'aria-hidden': 'true', text: String(i + 1) }), h('span', { text: g.title })),
      h('ul', { class: 'ns-lines' }, g.lines.map((t) => h('li', { class: 'ns-line', text: t })))));
    const el = h('dialog', { class: 'sheet ns-sheet', 'aria-labelledby': id },
      h('div', { class: 'sheet-head' }, h('h2', { class: 'h2', id, text: n.title }), close),
      h('div', { class: 'sheet-body' }, sample.el, h('section',{class:'ns-group'}, h('p',{text:n.example}), h('p',{text:n.check})), groups, h('p', { class: 'fine ns-foot', text: n.foot })));
    let back = null;
    let leaving = false;
    const done = () => {
      if (leaving || !el.open) return;
      if (!reduce() && typeof el.animate === 'function') {
        leaving = true;
        const a = el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(12px)', opacity: 0 }], { duration: 160, easing: 'ease-in' });
        a.onfinish = () => { leaving = false; shut(el); };
      } else shut(el);
    };
    close.addEventListener('click', done);
    el.addEventListener('click', (e) => { if (e.target === el) done(); });
    // 창 안의 Escape는 창만 닫는다. 휴대폰의 아래 판까지 내리지 않게 문서로 올려 보내지 않는다
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
    el.addEventListener('close', () => { leaving = false; if (back && document.contains(back)) back.focus({ preventScroll: true }); back = null; });
    document.body.appendChild(el);
    return {
      el,
      open(opener) {
        if (el.open) return;
        back = opener || document.activeElement;
        sample.reset();
        A.dom.raise(el);
        const body = el.querySelector('.sheet-body');
        if (body) body.scrollTop = 0;
        close.focus({ preventScroll: true });
      }
    };
  }
  function openRules(opener) {
    if (!sheet) sheet = buildSheet();
    sheet.open(opener);
  }
  const rulesButton = (cls) => A.dom.h('button', { type: 'button', class: 'btn-text ns-open' + (cls ? ' ' + cls : ''), 'data-k': 'noshow-open',
    on: { click: (e) => openRules(e.currentTarget) } }, N().open);

  // ---------- 손님: 아래 버튼 줄 (ui.js updateBar 끝에서 부른다) ----------
  let parts = null;
  function barParts(d) {
    const { h } = A.dom;
    const open = rulesButton('ns-bar-open');
    const said = h('p', { class: 'ns-said', role: 'status', hidden: true });
    const tryBtn = h('button', { type: 'button', class: 'btn-text ns-try', 'data-k': 'noshow-try' });
    tryBtn.addEventListener('click', () => {
      tries = tries >= 2 ? 0 : nextTry(tries);
      paintTry();
    });
    const box = h('div', { class: 'ns-try-box', hidden: true }, said, tryBtn);
    d.note.after(open, box);
    return { open, said, tryBtn, box };
  }
  function paintTry() {
    if (!parts) return;
    const { put, setText, show } = A.dom;
    put(parts.said, tryLine(tries));
    show(parts.said, tries > 0);
    setText(parts.tryBtn, tries >= 2 ? N().again : N().tryIt);
    parts.tryBtn.setAttribute('data-k', tries >= 2 ? 'noshow-again' : 'noshow-try');
  }
  const labelOf = (s) => (A.alley && A.alley.label ? A.alley.label(s) : s.id);
  function goShop(st, text) {
    const g = A.copy.guest;
    return ((st && st.shops) || []).find((s) => g.goTo(labelOf(s)) === text) || null;
  }
  function bar(d, b, st) {
    if (!d || !d.note || !A.dom) return;
    if (!parts) parts = barParts(d);
    const { show, setText, put } = A.dom;
    // 예약하는 큰 단추와 그 아래 한 줄이 있을 때만 (손님의 예약 단계)
    const going = !!(b && b.main && b.main.go && b.note);
    show(parts.open, going);
    let won = 0;
    if (going) {
      const s = goShop(st, b.main.text);
      won = s ? depositOf(s.id) : 0;
      if (won) {
        setText(d.mainBtn, goText(b.main.text, won));
        put(d.note, pilot(s) ? N().paid : noteText(b.note, won));
      }
    }
    // 예약금의 한 줄은 무료라는 한 줄보다 길다. 좁은 휴대폰에서 잘리지 않고 두 줄로 내려가게 한다 (css/noshow.css)
    A.dom.flag(d.note, 'ns-won', !!won);
    // 결과 뒤: 지금 가요 / 가게에 왔어요 옆의 조용한 한 줄
    const r = A.copy.result;
    const after = !!(b && b.main && st && st.phase === 'result' && st.role === 'guest' && (b.main.text === r.leave || b.main.text === r.arrive)) && !staging();
    show(parts.box, after);
    if (after) paintTry();
  }

  // ---------- 손님: 목록의 한 줄 (guest.js row.fill에서 부른다) ----------
  function row(el, x) {
    if (!el || !x || !A.dom) return;
    let advice = el.querySelector('.ns-advice');
    const tips = [];
    if (pilot(x)) tips.push(N().selected);
    if (x.mine && x.count === 1 && x.m > 1) tips.push(N().firstGuest(x.m, x.k || 4));
    if (tips.length && !advice) {
      advice = A.dom.h('p', {class:'fine ns-advice'});
      el.querySelector('.row-main').appendChild(advice);
    }
    if (advice) { advice.hidden = !tips.length; A.dom.setText(advice,tips.join(' ')); }
    let t = el.querySelector('.ns-tag');
    const won = depositOf(x.id);
    if (!won) { if (t) t.hidden = true; return; }
    if (!t) {
      t = A.dom.h('span', { class: 'ns-tag num' });
      const name = el.querySelector('.row-name');
      if (name) name.after(t); else el.appendChild(t);
    }
    t.hidden = false;
    A.dom.setText(t, N().tag(N().won(won)));
  }

  // ---------- 사장님: 16시 조건 (ui.js buildCondition에서 부른다) ----------
  // el: 조건 화면, before: 이 앞에 넣는다, shopId(): 지금 내 가게의 id
  function condition(el, before, shopId, shop) {
    if (!el || !A.dom) return null;
    const { h, nid, radios } = A.dom;
    const n = N();
    const id = nid('deposit');
    const pick = radios({ kind: 'seg seg-fill', labelledby: id,
      options: n.amounts.map((v) => ({ value: v, text: n.won(v) })),
      onChange: (v) => { if (setDeposit(shopId(), v)) sync(); } });
    pick.el.setAttribute('data-k', 'deposit');
    pick.el.setAttribute('aria-describedby', id + '-help');
    const help = h('p', { class: 'fine ns-help', id: id + '-help', text: n.depositHelp });
    const sample = preview();
    const box = h('div', { class: 'choice ns-deposit' }, h('span', { class: 'choice-label', id, text: n.deposit }), h('div', { class: 'choice-ctl' }, pick.el), help,
      sample.el, rulesButton('ns-owner-open'));
    if (before && before.parentNode === el) el.insertBefore(box, before); else el.appendChild(box);
    const sync = () => {
      const s = shop();
      pick.set(depositOf(shopId()));
      sample.el.hidden = !pilot(s);
      help.hidden = !sample.el.hidden;
      A.dom.setText(help, s.id === 'A' && s.trade === 'cafe' ? n.hint : n.depositHelp);
      if (sample.el.hidden) sample.reset();
    };
    sync();
    return { el: box, sync };
  }

  A.noshow = { quote, pilot, setDeposit, depositOf, goText, noteText, nextTry, tryLine, reset, openRules, bar, row, condition };
  if (typeof module !== 'undefined') module.exports = A.noshow;
})(globalThis.Alley = globalThis.Alley || {});
