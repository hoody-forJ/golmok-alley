// 걸어갈 범위: 큰 −와 + 사이의 값, 그리고 값을 누르면 나오는 직접 넣기 창.
// 넣은 글을 m로 읽고 한도를 보는 일은 read가 맡는다. 범위를 바꾸는 일은 act가 한다.
(function (A) {
  const T = () => A.copy.place;
  const P = () => A.place;
  const METRES = { m: 1, km: 1000 };
  // 한 번에 고르는 범위(m). 한도 밖의 값은 창을 열 때 빼고 보인다
  const QUICK = [150, 300, 500];
  const quick = (lo, hi) => QUICK.filter((m) => m >= lo && m <= hi);

  // 글을 m로 읽는다. 한도 밖이거나 수가 아니면 null. 10m 칸에 맞춘다
  function read(text, unit, lo, hi) {
    const t = String(text).trim().replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(t)) return null;
    const m = Math.round(Number((Number(t) * METRES[unit]).toFixed(6)));
    return m >= lo && m <= hi ? Math.round(m / P().SNAP) * P().SNAP : null;
  }
  const write = (m, unit) => String(m / METRES[unit]);

  // 직접 넣기 창. done(반경, 한 번에 바꾸는 크기)
  function sheet(done, act) {
    const { h, setText, flag, radios, nid } = A.dom;
    const c = T();
    const id = nid('range');
    let unit = 'm';
    let hi = P().R_MIN;
    let by = P().SNAP;
    const limits = () => c.hint(write(P().R_MIN, unit), write(hi, unit), unit);
    function field(label, name) {
      const fid = id + name;
      const input = h('input', { id: fid, class: 'input num', type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-describedby': fid + '-hint' });
      const unitText = h('span', { class: 'field-unit', 'aria-hidden': 'true' });
      const hint = h('p', { id: fid + '-hint', class: 'fine', 'aria-live': 'polite' });
      const value = () => read(input.value, unit, P().R_MIN, hi);
      const check = () => {
        const bad = value() === null;
        if (bad) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
        flag(hint, 'form-warning', bad);
        setText(hint, limits());
        return !bad;
      };
      input.addEventListener('input', check);
      return { input, value, check, draw(m) { input.value = write(m, unit); setText(unitText, unit); check(); },
        el: h('div', { class: 'field' }, h('label', { for: fid, class: 'field-label', text: label }), h('div', { class: 'field-box' }, input, unitText), hint) };
    }
    const size = field(c.size, '-size');
    const step = field(c.step, '-step');
    const units = radios({ kind: 'seg seg-fill', label: c.unit, options: Object.keys(METRES).map((u) => ({ value: u, text: c.units[u] })), onChange: turn });
    // 단위를 바꿔도 거리는 그대로 둔다. 잘못 넣은 칸은 한도의 처음 값으로 돌아간다
    function turn(u) {
      const now = [size, step].map((f) => f.value() || P().R_MIN);
      unit = u;
      units.set(u);
      [size, step].forEach((f, i) => f.draw(now[i]));
    }
    const close = h('button', { type: 'button', class: 'btn-text' }, A.copy.header.close);
    // 성수동의 역 세 곳. 누르면 창을 닫고 그 역 둘레로 옮긴다
    const names = act && act.stations ? act.stations() : [];
    const fromId = id + '-from';
    const from = names.length < 2 ? null : h('div', { class: 'field', role: 'group', 'aria-labelledby': fromId }, h('p', { class: 'field-label', id: fromId, text: c.from }),
      h('div', { class: 'chips' }, names.map((n) => h('button', { type: 'button', class: 'opt', text: n, on: { click: () => { A.dom.shut(el); act.station(n); } } }))));
    // 자주 쓰는 범위. 누르면 직접 넣고 '이대로 하기'를 누른 것과 같은 길(done)로 바꾸고 창을 닫는다
    const quickId = id + '-quick';
    const picks = QUICK.map((m) => h('button', { type: 'button', class: 'opt', 'aria-pressed': 'false', 'data-m': String(m), text: c.radius(m),
      on: { click: () => { A.dom.shut(el); done(m, by); } } }));
    const fast = h('div', { class: 'field', role: 'group', 'aria-labelledby': quickId }, h('p', { class: 'field-label', id: quickId, text: c.quick }),
      h('div', { class: 'chips' }, picks));
    const form = h('form', { class: 'range-form', novalidate: true }, h('p', { class: 'fine range-wider', text: c.wider }), from, fast, units.el, size.el, step.el, h('p', { class: 'fine', text: c.grid }),
      h('button', { type: 'submit', class: 'btn btn-main' }, c.apply));
    const el = h('dialog', { class: 'sheet sheet-small', 'aria-labelledby': id },
      h('div', { class: 'sheet-head' }, h('h2', { class: 'h2', id, text: c.title }), close), h('div', { class: 'sheet-body' }, form));
    close.addEventListener('click', () => A.dom.shut(el));
    el.addEventListener('click', (e) => { if (e.target === el) A.dom.shut(el); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const wrong = [size, step].find((f) => !f.check());
      if (wrong) { wrong.input.focus(); return; }
      const to = [size.value(), step.value()];
      A.dom.shut(el);
      done(...to);
    });
    return {
      el,
      open(r, inc, max) {
        hi = max;
        by = inc;
        const can = quick(P().R_MIN, hi);
        picks.forEach((b) => {
          const m = Number(b.dataset.m);
          A.dom.show(b, can.includes(m));
          b.setAttribute('aria-pressed', String(m === r));
        });
        A.dom.show(fast, can.length > 0);
        unit = 'm';
        units.set(unit);
        size.draw(r);
        step.draw(inc);
        A.dom.raise(el);
        size.input.select();
      }
    };
  }

  function control(act) {
    const { h, put, setText, icon } = A.dom;
    const c = T();
    const value = h('span', { class: 'radius-value num' });
    const walk = h('span', { class: 'radius-walk' });
    const button = (kind, label, run) => h('button', { type: 'button', class: 'step-btn', 'aria-label': label, on: { click: run } }, icon(kind));
    const less = button('minus', c.smaller, () => act.smaller());
    const more = button('plus', c.bigger, () => act.bigger());
    let now = [0, 0, 0];
    const ask = sheet(act.range, act);
    const open = h('button', { type: 'button', class: 'radius-now', on: { click: () => ask.open(...now) } }, value, walk);
    return {
      el: h('div', { class: 'radius', role: 'group', 'aria-label': c.label }, less, open, more, ask.el),
      set(r, step, max) {
        now = [r, step, max];
        setText(value, c.radius(r));
        put(walk, c.walk(P().minutes(r)));
        open.setAttribute('aria-label', c.open(r, P().minutes(r)));
        less.disabled = r <= step;
        more.disabled = r >= max;
      }
    };
  }

  A.range = { read, quick, sheet, control };
  if (typeof module !== 'undefined') module.exports = A.range;
})(globalThis.Alley = globalThis.Alley || {});
