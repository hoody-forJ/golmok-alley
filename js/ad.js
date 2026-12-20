// 예시 광고 (FACTS_ADD A18): 돈을 낸 가게를 목록에서 조금 더 크게 보여 주는 예시.
// 디저트 E의 줄 하나에만 표시와 예시 문구, 알림 한 줄을 더한다. 사장님 화면에는 한 줄을 더한다.
// 순서와 가게 수는 바꾸지 않는다: 줄을 옮기거나 더하지 않고, 목록이 이미 만든 그 줄을 꾸미기만 한다.
// 값(가격)은 어디에도 적지 않는다.
(function (A) {
  'use strict';
  const SHOP = 'E';
  const isAd = (id) => String(id) === SHOP;

  // 손님 목록의 한 줄 (guest.js row.fill에서 부른다). el: 그 줄(li), x: 그 줄의 가게
  function row(el, x) {
    if (!el || !x || !A.dom) return;
    const on = isAd(x.id);
    el.classList.toggle('is-ad', on);
    let offer = el.querySelector('.ad-offer');
    let note = el.querySelector('.ad-note');
    if (!on) {
      if (offer) offer.hidden = true;
      if (note) note.hidden = true;
      return;
    }
    if (!offer) {
      const { h } = A.dom;
      const c = A.copy.ad;
      offer = h('p', { class: 'ad-offer', 'data-k': 'ad-card' },
        h('span', { class: 'ad-chip', text: c.chip }),
        h('span', { class: 'ad-text', text: c.offer }));
      note = h('p', { class: 'fine ad-note', 'data-k': 'ad-note', text: c.note });
      const main = el.querySelector('.row-main');
      const head = el.querySelector('.row-head');
      if (head) head.after(offer); else if (main) main.prepend(offer);
      if (main) main.appendChild(note);
    }
    offer.hidden = false;
    if (note) note.hidden = false;
  }

  // 사장님이 조건을 정하는 화면 끝의 조용한 한 줄
  function owner() {
    return A.dom.h('p', { class: 'fine ad-owner', 'data-k': 'ad-owner', text: A.copy.ad.owner });
  }

  A.ad = { SHOP, isAd, row, owner };
  if (typeof module !== 'undefined') module.exports = A.ad;
})(globalThis.Alley = globalThis.Alley || {});
