// 보고서의 둘째 보기. 상인회와 자치구가 이 밤에서 무엇을 얻는지, 8주 시범의 목표와 그다음을 보인다.
// 가상의 밤에서 나온 수, 실제 밤 기록, 아직 재지 않은 목표를 섞지 않고 저마다 표시를 단다.
// 목표의 수는 잰 값이 아니라 예시다. 바꿔 보면 8주 뒤의 결정이 어떻게 달라지는지 보인다.
// 모양은 조용한 문서다: 칸마다 제목 하나와 머리선 하나, 카드 안에 카드를 두지 않는다 (css/report.css)
(function (A) {
  const C = () => A.copy.buyer;

  // 이 밤의 세 줄: [이름, 값, 덧붙이는 말]
  function lines(state) {
    const c = C();
    const t = A.visit.town(state);
    return [
      [c.lit, t.lit ? c.litYes(t.open) : c.litNo, ''],
      [c.covered, t.lit ? c.coveredValue(t.covered, t.known) : c.coveredNone, t.unknown ? c.unknown(t.unknown) : ''],
      [c.came, t.lit ? c.cameValue(t.came, t.promised) : c.cameNone, t.lit ? c.cameRate(t.rate) : '']
    ];
  }

  // 예시 수로 본 결정: 모두 넘으면 늘리고, 하나 이하만 넘으면 멈추고, 나머지는 고친다
  function decide(values) {
    const goals = C().goalList;
    const passed = goals.filter((g) => values[g.id] * 100 >= g.target * g.of).length;
    return { passed, all: goals.length, step: passed === goals.length ? 'grow' : passed <= 1 ? 'stop' : 'fix' };
  }

  const firstValues = () => C().goalList.reduce((out, g) => Object.assign(out, { [g.id]: g.start }), {});
  // 목표를 모두 이루는 가장 작은 수. 단추 한 칸(step)씩 움직이므로 그 배수로 올린다
  const goalValues = () => C().goalList.reduce((out, g) => {
    const n = Math.ceil((g.target * g.of) / 100 / g.step) * g.step;
    return Object.assign(out, { [g.id]: Math.min(g.of, n) });
  }, {});
  const same = (a, b) => C().goalList.every((g) => a[g.id] === b[g.id]);
  // 다른 보기에 다녀와도 바꾼 수는 남는다
  let values = null;

  function goals() {
    const { h, setText, flag, stepper } = A.dom;
    const c = C();
    const word = A.copy.condition;
    values = values || firstValues();
    const passed = h('p', { class: 'rp-muted' });
    const name = h('p', { class: 'by-decision' });
    const why = h('p', { class: 'rp-text' });
    const rows = c.goalList.map((g) => {
      const turn = (d) => () => { values = Object.assign({}, values, { [g.id]: Math.min(g.of, Math.max(0, values[g.id] + d)) }); draw(); };
      const step = stepper({ label: g.name, lessText: word.less, moreText: word.more, onLess: turn(-g.step), onMore: turn(g.step) });
      const now = h('span', { class: 'by-now num' });
      step.slot.append(now);
      return {
        el: h('li', { class: 'by-goal' }, step.el, h('p', { class: 'rp-muted', text: c.goal(g.target) })),
        draw() {
          const n = values[g.id];
          const pct = Math.round((n * 100) / g.of);
          const met = n * 100 >= g.target * g.of;
          step.set(c.of(n, g.of), n > 0, n < g.of);
          setText(now, met ? c.met(pct) : c.short(pct));
          flag(now, 'is-met', met);
        }
      };
    });
    // 한 번에 고르는 두 예시. 지금 수와 같은 쪽이 눌린 것으로 보인다
    const presets = [[c.presetGoal, goalValues], [c.presetFirst, firstValues]].map(([text, make]) => {
      const b = h('button', { type: 'button', class: 'by-preset', 'aria-pressed': 'false', text });
      b.addEventListener('click', () => { values = make(); draw(); });
      return { b, make };
    });
    // 셋 가운데 지금의 결정만 먹색으로 보인다. 나머지 둘은 흐린 글자로 남겨 세 갈래가 늘 한눈에 보인다
    const three = h('ol', { class: 'by-three', 'aria-hidden': 'true' }, Object.keys(c.decide).map((k) => h('li', { 'data-step': k, text: c.decide[k][0] })));
    function draw() {
      rows.forEach((r) => r.draw());
      presets.forEach((p) => p.b.setAttribute('aria-pressed', String(same(values, p.make()))));
      const d = decide(values);
      setText(passed, c.passed(d.passed, d.all));
      setText(name, c.decide[d.step][0]);
      setText(why, c.decide[d.step][1]);
      [...three.children].forEach((li) => flag(li, 'is-now', li.dataset.step === d.step));
    }
    draw();
    // 처음에는 결과만 읽는다. 수를 바꾸는 단추는 눌러야 나온다
    const tune = h('button', { type: 'button', class: 'btn-text by-tune', 'aria-expanded': 'false', text: c.tune });
    const list = h('ul', { class: 'by-goals is-still' }, rows.map((r) => r.el));
    tune.addEventListener('click', () => { const on = list.classList.toggle('is-still') === false; tune.setAttribute('aria-expanded', String(on)); });
    const tools = h('div', { class: 'by-tools' }, h('div', { class: 'by-presets', role: 'group', 'aria-label': c.presets }, presets.map((p) => p.b)), tune);
    const answer = h('div', { class: 'by-answer', role: 'status' }, name, why, passed);
    return part(c.goals, c.sample, h('p', { class: 'rp-muted by-first' }, c.sampleLine), three, answer, tools, list);
  }

  // 칸 하나: 작은 표시(가상, 실제 기록, 예시 수, 제안 · 협의 전)는 글자로 제목 위에 둔다. 칩이 아니다
  function part(title, label, ...body) {
    const { h } = A.dom;
    const id = A.dom.nid('buyer');
    return h('section', { class: 'rp-card by-part', 'aria-labelledby': id },
      h('div', { class: 'rp-card-head' }, label ? h('span', { class: 'rp-tag', text: label }) : null, h('h2', { class: 'rp-h3', id, text: title })), body);
  }

  // [이름, 값, 덧붙이는 말]의 줄. 장부처럼 이름은 왼쪽, 값은 오른쪽. 이름이 길면 stack으로 이름 아래에 값을 둔다
  const pairs = (list, stack) => {
    const { h } = A.dom;
    return h('dl', { class: 'by-list' + (stack ? ' by-stack' : '') }, list.map(([k, v, sub]) => h('div', { class: 'by-row' },
      h('dt', { text: k }), h('dd', { class: 'num', text: v }), sub ? h('dd', { class: 'by-sub', text: sub }) : null)));
  };

  // 이용료와 함께할 곳: 모두 제안이고 아직 아무와도 이야기하기 전이다. 하려는 차례는 따로 맨 끝에 둔다
  function fee() {
    const { h } = A.dom;
    const c = C();
    return part(c.feeTitle, c.feeTag, pairs(c.fee),
      h('h3', { class: 'rp-h4 by-h4', text: c.feeMaxTitle }), pairs(c.feeMax, true), h('p', { class: 'rp-muted', text: c.feeMaxNote }));
  }
  function steps() {
    const { h } = A.dom;
    const c = C();
    return part(c.feeStepsTitle, c.feeTag, pairs(c.feeSteps, true), h('p', { class: 'rp-muted', text: c.note }));
  }

  // 성수 가게에 물어본 답: 언제 몇 곳에 물었는지, 답 세 줄, 그래서 어떻게 하려는지. 수가 맞지 않으면 칸째 뺀다
  function asked() {
    const { h, ht } = A.dom;
    const said = A.survey ? A.survey.lines() : [];
    if (!said.length) return null;
    const s = A.copy.survey;
    // 수 다음에 팀의 읽기(가설), 그다음에 그래서 어떻게 하려는지
    return part(s.title, A.copy.tag.real, ht('p', { class: 'rp-text' }, said[0]), pairs(A.survey.rows()),
      ht('p', { class: 'rp-text' }, s.reading), ht('p', { class: 'rp-text' }, said[2]), h('p', { class: 'rp-muted', text: s.fine }));
  }

  // 왜 성수부터인가: 여덟 곳을 같은 잣대로 본 가는 막대. 사람은 회색, 결제는 먹색, 저녁 수준(100)에 선 하나.
  // 값은 막대 끝에 적는다. 성수 줄은 색이 아니라 굵기로 표시한다
  function towns() {
    const { h, ht } = A.dom;
    const T = A.towns;
    if (!T || !T.rows || T.rows.length < 3) return null;
    const c = A.copy.towns;
    const mark = (place) => (place === T.pilot ? c.pilot : place === T.next ? c.next : '');
    const bar = (kind, label, v) => h('div', { class: 'by-cbar is-' + kind, style: '--v:' + Math.min(100, v) + '%' },
      h('span', { class: 'sr-only', text: label + ' ' }), h('span', { class: 'by-cfill', 'aria-hidden': 'true' }), h('b', { class: 'num', text: c.value(v) }));
    const head = h('div', { class: 'by-crow by-chead', 'aria-hidden': 'true' },
      h('span', { class: 'by-ckey' }, h('i', { class: 'is-people' }), c.people, h('i', { class: 'is-pay' }), c.paid),
      h('span', { class: 'by-cref', text: A.copy.report.evenLevel }));
    const list = h('ul', { class: 'by-chart' }, T.rows.map((r) => {
      const m = mark(r.place);
      return h('li', { class: 'by-crow' + (r.place === T.pilot ? ' is-pilot' : '') },
        h('p', { class: 'by-cname' }, h('span', { text: r.place }), m ? h('span', { class: 'by-cmark', text: m }) : null),
        h('div', { class: 'by-cbars' }, bar('people', c.people, r.pop), bar('pay', c.paid, r.pay)));
    }));
    return part(c.title, A.copy.tag.real, ht('p', { class: 'rp-text' }, c.line), ht('p', { class: 'rp-text' }, c.pick(T.rows[0].place, T.rows[1].place, T.rows[2].place)),
      h('div', { class: 'by-chartbox' }, head, list),
      h('p', { class: 'rp-muted', text: c.source(T.source, T.period) }), c.fine.map((x) => h('p', { class: 'rp-muted', text: x })),
      h('p', { class: 'rp-text', text: C().city }));
  }

  // 상인회 사람이 읽는 차례: 이 밤의 기록 → 이용료 → 8주 뒤의 결정 → 왜 성수 → 가게에 물어본 답 → 하려는 차례.
  // 성수의 다섯 밤은 이 아래의 '성수카페거리의 실제 밤 보기'(js/report.js)가 맡는다. 같은 것을 두 번 보이지 않는다
  function view(state) {
    const { h, ht } = A.dom;
    const c = C();
    return h('div', { class: 'by' },
      ht('p', { class: 'rp-text by-lead' }, c.lead),
      part(c.title, A.copy.tag.virtual, pairs(lines(state))),
      fee(),
      goals(),
      towns(),
      asked(),
      steps());
  }

  A.buyer = { lines, decide, firstValues, goalValues, view };
  if (typeof module !== 'undefined') module.exports = A.buyer;
})(globalThis.Alley = globalThis.Alley || {});
