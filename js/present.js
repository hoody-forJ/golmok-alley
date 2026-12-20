// 발표할 때만 쓰는 숫자 키. 주소에 ?present=1이 있을 때만 켜진다.
// 따로 만든 장면이 아니라, 화면의 단추가 부르는 함수를 같은 순서로 부른다.
(function (A) {
  const on = (search) => /[?&]present=1(&|$)/.test(search || '');

  // do: { act, judged(), openQr(), closeQr() }
  // 4로 부른 큰 QR은 방이 이어지면 열린다. 다른 키를 누르면 그 부름을 거둔다.
  // 거두지 않으면 망이 늦게 돌아왔을 때 다른 장면 위로 QR 판이 튀어나온다
  function keysOf(d) {
    const drop = () => { if (typeof d.closeQr === 'function') d.closeQr(); };
    const unlit = () => { d.act.restart(); d.act.judge(); };
    const lit = () => { d.act.restart(); d.act.pledge('A'); d.act.judge(); };
    return {
      1: () => { drop(); d.act.restart(); },
      2: () => { drop(); unlit(); },
      3: () => { drop(); lit(); },
      4: () => { d.act.restart(); d.act.together(); d.openQr(); },
      5: () => { drop(); if (!d.judged()) lit(); d.act.report(); },
      6: () => { drop(); lit(); d.act.other(); }
    };
  }

  // 열려 있는 창(출처, 범위 직접 넣기)을 닫고 장면을 바꾼다. 창 뒤에서 장면만 바뀌지 않게 한다
  // 닫은 창을 돌려준다
  function shutDialogs() {
    const open = Array.from(document.querySelectorAll('dialog[open]'));
    open.forEach((el) => {
      if (A.dom && typeof A.dom.shut === 'function') A.dom.shut(el);
      else if (typeof el.close === 'function') el.close();
      else el.removeAttribute('open');
    });
    return open;
  }

  // 창의 close 알림은 키가 장면을 바꾼 뒤에 온다. 그때 창이 연 단추로 포커스를 돌려보내므로
  // 키가 옮겨 둔 자리(새 장면의 제목, QR 판)로 다시 가져온다
  function keepFocus(shut) {
    const want = document.activeElement;
    if (!want) return;
    shut.forEach((el) => el.addEventListener('close', () => {
      if (document.activeElement !== want && document.contains(want)) want.focus({ preventScroll: true });
    }, { once: true }));
  }

  function mount(d) {
    const keys = keysOf(d);
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
      if (keys[e.key]) { e.preventDefault(); const shut = shutDialogs(); keys[e.key](); keepFocus(shut); }
    });
    // 4 뒤에 마우스나 손가락으로 무엇이든 누르면 기다리던 큰 QR 부름을 거둔다. 망이 늦게 돌아와도
    // 발표자가 옮겨 간 장면 위로 판이 튀어나오지 않는다. 판 안을 누르는 것과 '크게 보기'로 여는 것은 그대로다
    document.addEventListener('pointerdown', (e) => {
      const t = e.target;
      if (t && typeof t.closest === 'function' && t.closest('.board')) return;
      if (typeof d.closeQr === 'function') d.closeQr();
      // 이미 열린 판은 판 밖을 누르면 닫힌다 (닫기 단추와 같은 길)
      const close = document.querySelector('.board:not([hidden]) .board-close');
      if (close) close.click();
    }, true);
  }

  A.present = { on, keysOf, mount };
  if (typeof module !== 'undefined') module.exports = A.present;
})(globalThis.Alley = globalThis.Alley || {});
