// 보고서의 작은 그래프 두 개. 손으로 그린 SVG이고 폭이 바뀌면 다시 그린다.
// 가로축은 17시부터 24시까지(분), 저녁은 17~21시, 밤은 21~24시다.
(function (A) {
  const NS = 'http://www.w3.org/2000/svg';
  const SPAN = 420;
  const SPLIT = 240;
  const TOP = 30;
  const BOTTOM = 22;

  // 0부터 시작하는 눈금을 두세 칸으로 고른다. 칸 크기는 1, 2, 5의 10배수다.
  function niceScale(value) {
    const v = Number.isFinite(value) && value > 0 ? value : 1;
    let step = 1;
    for (let p = 1; p <= 1e12; p *= 10) {
      const hit = [1, 2, 5].map((k) => k * p).find((s) => s * 3 >= v);
      if (hit) { step = hit; break; }
    }
    const n = Math.max(2, Math.ceil(v / step));
    return { max: n * step, step };
  }

  // 12px 글자의 폭을 잰다
  let ctx = null;
  function measure(str, el) {
    if (!ctx) ctx = document.createElement('canvas').getContext('2d');
    ctx.font = '400 12px ' + getComputedStyle(el || document.body).fontFamily;
    return ctx.measureText(str).width;
  }

  // 세로축 숫자가 들어갈 왼쪽 폭. 두 그래프가 같은 값을 써서 시간축이 맞는다
  function gutter(labels, el) {
    return Math.ceil(Math.max(...labels.map((t) => measure(t, el)))) + 10;
  }

  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function text(parent, x, y, str, cls, anchor) {
    const t = svg('text', { x, y, class: cls, 'text-anchor': anchor || 'start' }, parent);
    t.textContent = str;
    return t;
  }

  // 글자 폭을 잰다. 화면에 없을 때는 글자 수로 어림한다.
  function widthOf(t) {
    let w = 0;
    try { w = t.getComputedTextLength(); } catch (e) { w = 0; }
    if (!w) w = [...t.textContent].reduce((s, c) => s + (/[0-9,.~ ]/.test(c) ? 7 : 12), 0);
    return w;
  }

  // 그래프 하나를 붙인다. spec은 update로 바꿀 수 있다.
  //  spec = { kind:'band'|'bars', label, gutter, yMax, step, items, means:{eve,late},
  //           text:{ unit, eve, late, mean(v), hidden, tick(v), clock(min) }, read(item) }
  //  band items: { m, lo, hi }   bars items: { m, v, gap }
  function mount(host, first) {
    let spec = first;
    let active = -1;
    let width = 0;
    let down = false;

    const wrap = document.createElement('div');
    wrap.className = 'ch';
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'group');
    const live = document.createElement('span');
    live.className = 'sr-only';
    live.setAttribute('aria-live', 'polite');
    const root = svg('svg', { class: 'ch-svg', 'aria-hidden': 'true', focusable: 'false' });
    wrap.appendChild(root);
    wrap.appendChild(live);
    host.appendChild(wrap);

    const xOf = (m) => spec.gutter + (m / SPAN) * (width - spec.gutter);
    const center = (it) => (spec.kind === 'bars' ? it.m + 5 : it.m);

    // 크기. '공개 안 됨' 표시가 시각 줄의 21시와 24시 사이에 안 들어가면 그 아래에 한 줄을 더한다
    function geometry() {
      const base = width < 480 ? 176 : 200;
      const bottom = base - BOTTOM;
      const axis = base - 5;
      const y = (v) => bottom - (v / spec.yMax) * (bottom - TOP);
      let legend = null;
      if (spec.kind === 'bars' && spec.items.some((it) => it.gap)) {
        const kw = measure(spec.text.hidden, wrap);
        const right = width - measure(spec.text.clock(SPAN), wrap) - 10;
        const left = xOf(SPLIT) + measure(spec.text.clock(SPLIT), wrap) / 2 + 10;
        legend = right - kw - 12 >= left ? { x: right, y: axis, kw } : { x: width, y: axis + 18, kw };
      }
      const h = legend && legend.y > axis ? base + 18 : base;
      return { h, bottom, axis, y, legend };
    }

    function draw() {
      width = Math.round(wrap.clientWidth);
      if (!width) return;
      const g = geometry();
      const { h, bottom, axis, y } = g;
      root.setAttribute('viewBox', '0 0 ' + width + ' ' + h);
      root.setAttribute('width', width);
      root.setAttribute('height', h);
      root.textContent = '';
      wrap.setAttribute('aria-label', spec.label);

      // 눈금선과 세로축 숫자
      const grid = svg('g', { class: 'ch-grid' }, root);
      for (let v = 0; v <= spec.yMax + 1e-9; v += spec.step) {
        const yy = Math.round(y(v)) + 0.5;
        svg('line', { x1: spec.gutter, x2: width, y1: yy, y2: yy, class: v === 0 ? 'ch-base' : 'ch-line' }, grid);
        text(grid, spec.gutter - 6, yy + 4, spec.text.tick(v), 'ch-tick', 'end');
      }
      text(grid, spec.gutter - 6, 15, spec.text.unit, 'ch-unit', 'end');
      const sx = Math.round(xOf(SPLIT)) + 0.5;
      svg('line', { x1: sx, x2: sx, y1: TOP - 6, y2: bottom, class: 'ch-line' }, grid);
      text(grid, spec.gutter, axis, spec.text.clock(0), 'ch-tick');
      text(grid, xOf(SPLIT), axis, spec.text.clock(SPLIT), 'ch-tick', 'middle');
      text(grid, width, axis, spec.text.clock(SPAN), 'ch-tick', 'end');

      // 저녁과 밤의 이름표: 색과 글자를 함께 쓴다
      const parts = svg('g', { class: 'ch-parts' }, root);
      [['eve', 0], ['late', SPLIT]].forEach(([part, m]) => {
        const x0 = xOf(m) + (m ? 6 : 0);
        const one = svg('g', null, parts);
        svg('rect', { x: x0, y: 6, width: 10, height: 10, rx: 2, class: 'ch-key-' + part }, one);
        const t = text(one, x0 + 14, 15, spec.text[part], 'ch-part');
        one.dataset.x1 = x0;
        one.dataset.x2 = x0 + 14 + widthOf(t);
      });

      // 평균선은 띠 그래프에서는 선 아래에, 막대 그래프에서는 막대 위에 둔다
      const under = svg('g', { class: 'ch-means' }, root);
      const data = svg('g', { class: 'ch-data' }, root);
      const over = svg('g', { class: 'ch-means' }, root);
      const labels = svg('g', { class: 'ch-labels' }, root);
      const boxes = [];
      if (spec.kind === 'band') drawBand(data, y);
      else drawBars(data, y, bottom);
      const lines = meanLines(spec.kind === 'band' ? under : over, y, boxes);      meanLabels(labels, lines, y, bottom, boxes);
      if (g.legend) {
        text(labels, g.legend.x, g.legend.y, spec.text.hidden, 'ch-tick', 'end');
        svg('circle', { cx: (g.legend.x - g.legend.kw - 9).toFixed(1), cy: g.legend.y - 4, r: 2.25, class: 'ch-gap' }, labels);
      }
      drawCursor();
    }

    function drawBand(g, y) {
      const items = spec.items;
      const split = items.findIndex((it) => it.m >= SPLIT);
      const runs = { eve: split < 0 ? items : items.slice(0, split + 1), late: split < 0 ? [] : items.slice(split) };
      for (const part of ['eve', 'late']) {
        const run = runs[part];
        if (run.length < 2) continue;
        const up = run.map((it) => xOf(it.m).toFixed(1) + ',' + y(it.hi).toFixed(1));
        const dn = run.slice().reverse().map((it) => xOf(it.m).toFixed(1) + ',' + y(it.lo).toFixed(1));
        svg('path', { d: 'M' + up.join('L') + 'L' + dn.join('L') + 'Z', class: 'ch-band-' + part }, g);
        const mid = run.map((it) => xOf(it.m).toFixed(1) + ',' + y((it.lo + it.hi) / 2).toFixed(1));
        svg('path', { d: 'M' + mid.join('L'), class: 'ch-mid-' + part }, g);
      }
    }

    function drawBars(g, y, bottom) {
      const slot = (width - spec.gutter) / (SPAN / 10);
      const bw = Math.max(2, Math.min(10, slot * 0.6));
      for (const it of spec.items) {
        const cx = xOf(it.m + 5);
        const part = it.m < SPLIT ? 'eve' : 'late';
        if (it.gap) {
          svg('circle', { cx: cx.toFixed(1), cy: bottom - 4, r: 2.25, class: 'ch-gap' }, g);
          continue;
        }
        if (!it.v) continue;
        const top = y(it.v);
        svg('rect', { x: (cx - bw / 2).toFixed(1), y: top.toFixed(1), width: bw.toFixed(1), height: (bottom - top).toFixed(1), class: 'ch-bar-' + part }, g);
      }
    }

    // 글자 상자가 그래프 값과 몇 번 겹치는지 센다. 띠 그래프는 옅은 띠가 아니라 진한 가운데 선만 센다
    // (띠는 평균선을 늘 가로지르므로 띠를 세면 글자가 21시 근처로 몰린다)
    function hits(box, y, bottom) {
      let n = 0;
      for (const it of spec.items) {
        const x = xOf(center(it));
        if (x < box.x1 - 4 || x > box.x2 + 4) continue;
        let top, low;
        if (spec.kind === 'band') { const mid = y((it.lo + it.hi) / 2); top = mid - 1.5; low = mid + 1.5; } else if (it.gap) { top = bottom - 8; low = bottom; } else { top = y(it.v || 0); low = bottom; }
        if (top < box.y2 + 2 && low > box.y1 - 2) n += 1;
      }
      return n;
    }
    const overlap = (a, b) => a.x1 < b.x2 + 6 && b.x1 < a.x2 + 6 && a.y1 < b.y2 + 2 && b.y1 < a.y2 + 2;

    // 자리마다 점수를 매겨 가장 낮은 곳에 글자를 둔다. 그래프 밖(10000)과 제 구간 밖(1000)은 거의 고르지 않고,
    // 다른 글자와 겹침(100), 값과 겹침(10), 자리 순서(cost) 순으로 따진다. 어느 자리든 하나는 고르므로 글자가 사라지지 않는다
    function place(t, w, candidates, y, bottom, boxes, lo, hi) {
      let best = null;
      for (const c of candidates) {
        const x1 = c.anchor === 'end' ? c.x - w : c.anchor === 'middle' ? c.x - w / 2 : c.x;
        const box = { x1, x2: x1 + w, y1: c.y - 11, y2: c.y + 2 };
        const outside = box.x1 < spec.gutter || box.x2 > width || box.y1 < TOP - 4 || box.y2 > bottom;
        const away = box.x1 < lo || box.x2 > hi;
        const score = (outside ? 10000 : 0) + (away ? 1000 : 0) + boxes.filter((b) => overlap(b, box)).length * 100 +
          hits(box, y, bottom) * 10 + c.cost;
        if (!best || score < best.score) best = { score, c, box };
      }
      t.setAttribute('x', best.c.x.toFixed(1));
      t.setAttribute('y', best.c.y.toFixed(1));
      t.setAttribute('text-anchor', best.c.anchor);
      boxes.push(best.box);
      return best.box;
    }

    // 저녁과 밤의 평균을 점선으로 긋는다. 선 자리도 글자가 피해 가도록 boxes에 넣는다
    function meanLines(g, y, boxes) {
      const ranges = { eve: [0, SPLIT], late: [SPLIT, SPAN] };
      const out = [];
      for (const part of ['eve', 'late']) {
        const v = spec.means[part];
        if (!Number.isFinite(v)) continue;
        const [a, b] = ranges[part];
        const yy = y(v);
        const line = { x1: (xOf(a) + 2).toFixed(1), x2: (xOf(b) - 2).toFixed(1), y1: yy.toFixed(1), y2: yy.toFixed(1) };
        // 흰 테두리는 띠 그래프에만 쓴다. 막대 위에 깔면 막대가 두 토막으로 보인다
        if (spec.kind === 'band') svg('line', Object.assign({ class: 'ch-mean-halo' }, line), g);
        svg('line', Object.assign({ class: 'ch-mean-' + part }, line), g);
        boxes.push({ x1: xOf(a) + 2, x2: xOf(b) - 2, y1: yy - 1, y2: yy + 1 });
        out.push({ part, v, a, b, yy });
      }
      return out;
    }

    // 평균값 글자는 제 구간(저녁 17~21시, 밤 21~24시) 안의 선 바로 위나 아래에만 둔다. 다른 구간으로 넘어가면
    // 어느 선의 값인지 헷갈린다. 저녁 글자는 왼쪽 끝부터, 밤 글자는 오른쪽 끝부터 찾아서 두 글자가 21시 근처에서 만나지 않게 한다
    function meanLabels(g, lines, y, bottom, boxes) {
      for (const l of lines) {
        const t = text(g, 0, 0, spec.text.mean(l.v), 'ch-note');
        const w = widthOf(t);
        const lo = xOf(l.a), hi = l.b >= SPAN ? width : xOf(l.b);
        const xa = lo + 4, xb = hi - 4;
        const near = l.part === 'eve' ? [xa, 'start'] : [xb, 'end'];
        const far = l.part === 'eve' ? [xb, 'end'] : [xa, 'start'];
        const spots = [near, [(xa + xb) / 2, 'middle'], far];
        const cands = [];
        spots.forEach(([x, anchor], i) => {
          cands.push({ x, y: l.yy - 5, anchor, cost: i * 2 });
          cands.push({ x, y: l.yy + 15, anchor, cost: i * 2 + 1 });
        });
        // 선이 바닥에 붙어 있고 바로 위에 '공개 안 됨' 표시가 줄지어 있을 때만 한 줄 더 위에 둔다(값 두 개와 겹치는 것보다 나쁘게 친다)
        spots.forEach(([x, anchor], i) => cands.push({ x, y: l.yy - 18, anchor, cost: 20 + i }));
        place(t, w, cands, y, bottom, boxes, lo, hi);
      }
    }

    // 고른 시각의 세로선과 읽은 값
    function drawCursor() {
      const old = root.querySelector('.ch-cursor');
      if (old) old.remove();
      const it = spec.items[active];
      const labels = [...root.querySelectorAll('.ch-parts > g')];
      labels.forEach((l) => l.classList.remove('ch-hide'));
      if (!it) { live.textContent = ''; return; }
      const { bottom, y } = geometry();
      const g = svg('g', { class: 'ch-cursor' }, root);
      const x = xOf(center(it));
      svg('line', { x1: x.toFixed(1), x2: x.toFixed(1), y1: TOP - 6, y2: bottom, class: 'ch-cursor-line' }, g);
      const part = it.m < SPLIT ? 'eve' : 'late';
      if (spec.kind === 'band') svg('circle', { cx: x.toFixed(1), cy: y((it.lo + it.hi) / 2).toFixed(1), r: 4, class: 'ch-dot-' + part }, g);
      else if (!it.gap) svg('circle', { cx: x.toFixed(1), cy: y(it.v || 0).toFixed(1), r: 4, class: 'ch-dot-' + part }, g);
      const str = spec.read(it);
      const rect = svg('rect', { y: 0, height: 22, rx: 6, class: 'ch-read-box' }, g);
      const t = text(g, 0, 16, str, 'ch-read');
      const w = widthOf(t) + 16;
      const left = Math.max(0, Math.min(width - w, x - w / 2));
      rect.setAttribute('x', left.toFixed(1));
      rect.setAttribute('width', w.toFixed(1));
      t.setAttribute('x', (left + 8).toFixed(1));
      // 읽은 값 상자에 반쯤 가려지는 이름표는 잠시 숨긴다
      labels.forEach((l) => { if (+l.dataset.x1 < left + w + 4 && +l.dataset.x2 > left - 4) l.classList.add('ch-hide'); });
      live.textContent = str;
    }

    function pick(clientX) {
      const r = wrap.getBoundingClientRect();
      const px = clientX - r.left;
      let best = -1, dist = Infinity;
      spec.items.forEach((it, i) => {
        const d = Math.abs(xOf(center(it)) - px);
        if (d < dist) { dist = d; best = i; }
      });
      if (best !== active) { active = best; drawCursor(); }
    }

    const onDown = (e) => { down = true; pick(e.clientX); };
    const onMove = (e) => { if (e.pointerType === 'mouse' || down) pick(e.clientX); };
    const onUp = () => { down = false; };
    const onLeave = (e) => { down = false; if (e.pointerType === 'mouse' && document.activeElement !== wrap) { active = -1; drawCursor(); } };
    const onKey = (e) => {
      const last = spec.items.length - 1;
      let next = active;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = active < 0 ? 0 : Math.min(last, active + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = active < 0 ? last : Math.max(0, active - 1);
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = last;
      else if (e.key === 'Escape' && active >= 0) next = -1;
      else return;
      e.preventDefault();
      active = next;
      drawCursor();
    };
    const onBlur = () => { active = -1; drawCursor(); };
    wrap.addEventListener('pointerdown', onDown);
    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerup', onUp);
    wrap.addEventListener('pointercancel', onUp);
    wrap.addEventListener('pointerleave', onLeave);
    wrap.addEventListener('keydown', onKey);
    wrap.addEventListener('blur', onBlur);

    let raf = 0;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      // 다시 그리면 높이가 바뀐다. 관찰 안에서 바로 바꾸면 브라우저가 'ResizeObserver loop' 오류를 내므로 다음 장면에서 그린다
      if (raf || Math.round(wrap.clientWidth) === width) return;
      raf = requestAnimationFrame(() => { raf = 0; if (wrap.isConnected && Math.round(wrap.clientWidth) !== width) draw(); });
    }) : null;
    if (ro) ro.observe(wrap);
    draw();

    return {
      update(next) {
        spec = next;
        if (active >= spec.items.length) active = -1;
        draw();
      },
      select(i) { active = i; drawCursor(); },
      destroy() {
        if (ro) ro.disconnect();
        wrap.remove();
      }
    };
  }

  A.charts = { niceScale, gutter, mount, SPAN, SPLIT };
  if (typeof module !== 'undefined') module.exports = A.charts;
})(globalThis.Alley = globalThis.Alley || {});
