// 첫 화면 아래에 접어 둔 글: 어떻게 하는지와 왜 필요한지, 그리고 성수의 실제 밤 기록.
(function (A) {
  const T = () => A.copy;
  // 기록한 밤들의 평균. 화면마다 같은 수를 쓴다
  const mean = (n, key) => Math.round(n.nights.reduce((s, q) => s + q[key], 0) / n.nights.length);

  function how(act) {
    const { h, ht, tag, icon, fold } = A.dom;
    const I = T().intro;
    const fine = (x) => ht('p', { class: 'fine' }, x);
    const part = (t, body) => h('section', { class: 'about-part' }, h('h2', { class: 'h3', text: t }), body);
    return fold(I.howTitle, [
      fine(I.virtual),
      h('ol', { class: 'steps' }, I.steps.map((s, i) => h('li', { class: 'step-item' },
        h('span', { class: 'step-no num', 'aria-hidden': 'true', text: String(i + 1) }),
        h('div', {}, ht('p', { class: 'step-title' }, s.title), ht('p', { class: 'step-text' }, s.text))))),
      part(I.whyTitle, [h('ul', { class: 'facts' }, I.why.map((w) => h('li', { class: 'fact' }, h('p', { class: 'fact-big num', text: w.big }), ht('p', { class: 'fact-text' }, w.text)))),
        h('p', { class: 'source' }, tag(T().tag.real, 'real'), ' ', ht('span', {}, I.whySource)), fine(I.whyMore)]),
      part(I.diffTitle, I.diff.map(fine)),
      h('button', { type: 'button', class: 'btn-text', on: { click: act.sources } }, icon('doc'), h('span', { text: T().header.sources }))], 'about');
  }

  // 첫 화면의 근거 한 줄. 누르면 다섯 밤의 그래프로 간다
  function reason(act) {
    const { h, ht, tag, icon } = A.dom;
    const n = A.nights;
    if (!n || !n.nights || !n.nights.length) return null;
    const c = T().night;
    return h('button', { type: 'button', class: 'reason', on: { click: act.nights } }, tag(T().tag.real, 'real'),
      ht('span', { class: 'reason-text' }, c.why(mean(n, 'payRatio'))), h('span', { class: 'sr-only', text: c.whyOpen }), icon('chevron'));
  }

  function night(act) {
    const { h, ht, tag, fold } = A.dom;
    const c = T().night;
    const n = A.nights;
    if (!n || !n.nights || !n.nights.length) return null;
    const last = n.nights[n.nights.length - 1];
    const lines = [c.how, c.days(n.nights.map((x) => x.date)), c.last(last.date, last.popRatio, last.payRatio), c.source];
    return fold(c.title, [h('p', { class: 'night-line' }, tag(T().tag.real, 'real'), ' ', ht('span', {}, c.line(n.place, mean(n, 'popRatio'), mean(n, 'payRatio')))),
      lines.map((x) => ht('p', { class: 'fine' }, x)),
      h('button', { type: 'button', class: 'btn btn-soft', on: { click: act.nights } }, c.more)], 'night-fold');
  }

  A.about = { how, night, reason, mean };
  if (typeof module !== 'undefined') module.exports = A.about;
})(globalThis.Alley = globalThis.Alley || {});
