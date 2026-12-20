// 첫 방문 시 앱 사용법을 게임 튜토리얼처럼 안내하는 인터랙티브 온보딩 모달
// - 네이티브 <dialog closedby="any"> + showModal() 사용 (Safari용 pointerdown/pointerup 폴백 포함)
// - localStorage로 첫 방문 1회만 자동 표시 (?present=1 발표 모드, #r=... 방 입장, ?notour=1 에서는 자동 표시 안 함)
// - 상단 헤더의 '사용법' 버튼으로 언제든 다시 열 수 있다
(function (A) {
  'use strict';

  const STORAGE_KEY = 'golmok-alley-tour-seen-v1';

  const STEPS = [
    {
      badge: 'STEP 1 · 서비스 소개',
      title: '예약이 모인 밤에만 골목이 함께 켜져요',
      body: '늦은 밤 손님이 없을까 봐 먼저 문을 닫던 성수 골목 가게들이, 저녁 8시 30분에 조건을 채우면 밤 11시 반까지 함께 불을 켜요.',
      tips: [
        '가게마다 목표 예약 인원과 함께 열 이웃 수를 미리 정해요.',
        '예약은 무료 체험이며 좌석 배정이나 결제는 이루어지지 않아요.',
        '20시 30분에 조건이 맞은 가게가 5곳 이상이면 함께 영업해요.'
      ],
      art: 'lamps'
    },
    {
      badge: 'STEP 2 · 지도 & 길안내',
      title: '성수동 실제 도로로 골목길을 안내해요',
      body: '지도에서 가게 핀을 누르거나 #조용한대화 같은 태그로 가게를 골라 보세요. 성수역이나 내 위치에서 실제 도로를 따라가는 도보 경로가 바로 그려져요.',
      tips: [
        '직선 거리가 아닌 실제 성수동 골목길 거리와 도보 시간을 계산해요.',
        '가게 카드의 “골목길 상세 경로 보기”에서 단계별 방향 안내를 확인해요.',
        '오른쪽 지도 버튼이나 반경 원으로 걸어갈 범위를 자유롭게 바꿀 수 있어요.',
        '상단 “성수 실제 지도” 탭으로 전환하면 실제 성수동 매장 700여 곳의 길안내와 나만의 코스도 짜 볼 수 있어요.'
      ],
      art: 'route'
    },
    {
      badge: 'STEP 3 · 20시 30분 결과 & 야간 코스',
      title: '내 예약 1건의 변화와 점등 코스를 확인해요',
      body: '카페 A에 예약하고 “20시 30분 결과 보기”를 눌러 보세요. 내 신청 1건이 0곳을 5곳으로 바꾸는 순간과 최적 야간 순회 코스를 볼 수 있어요.',
      tips: [
        '“다른 가게에 예약했다면?”으로 같은 신청 수인데 결과가 달라지는 이유를 비교해요.',
        '불 켜진 5개 가게를 최단 도보 순서로 잇는 “오늘 밤 점등 코스”를 지도에 띄워요.',
        '“코스 따라 걷기”로 5곳을 순서대로 도는 동선을 미리 체험해 볼 수 있어요.'
      ],
      art: 'course'
    },
    {
      badge: 'STEP 4 · 출발 시뮬레이션 & 보고서',
      title: '지금 가요! 골목길을 따라 직접 걸어 보세요',
      body: '결과 화면에서 “지금 가요”를 누르면 실제 성수동 길을 따라 이동하는 도보 안내가 시작돼요. 도착 후 다음 날 보고서와 사장님 체험도 이어서 볼 수 있어요.',
      tips: [
        '일시정지·2x 속도·단계별 강조 표시로 실제 걷는 흐름을 그대로 살펴봐요.',
        '도착 후 “가게에 왔어요”를 누르면 다음 날 보고서의 방문 숫자가 반영돼요.',
        '언제든 상단 “사용법” 버튼을 눌러 이 안내를 다시 열 수 있어요.'
      ],
      art: 'walk'
    }
  ];

  function artMarkup(kind) {
    if (kind === 'lamps') {
      return (
        '<svg class="tour-svg" viewBox="0 0 320 148" aria-hidden="true">' +
          '<rect width="320" height="148" rx="12" fill="#13161D"/>' +
          '<path d="M24 126H296" stroke="rgba(255,255,255,0.12)" stroke-width="2" stroke-linecap="round"/>' +
          '<path d="M36 96 L90 96 L90 54 L140 54 L140 96 L186 96 L186 44 L236 44 L236 96 L284 96" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2"/>' +
          '<g class="tour-glow">' +
            '<circle cx="64" cy="96" r="24" fill="rgba(242,163,58,0.22)"/>' +
            '<circle cx="115" cy="70" r="26" fill="rgba(242,163,58,0.26)"/>' +
            '<circle cx="164" cy="94" r="22" fill="rgba(242,163,58,0.20)"/>' +
            '<circle cx="211" cy="64" r="28" fill="rgba(242,163,58,0.28)"/>' +
            '<circle cx="260" cy="94" r="24" fill="rgba(242,163,58,0.22)"/>' +
          '</g>' +
          '<circle cx="64" cy="96" r="6" fill="#F2A33A"/><circle cx="115" cy="70" r="6.5" fill="#F2A33A"/>' +
          '<circle cx="164" cy="94" r="5.5" fill="#F2A33A"/><circle cx="211" cy="64" r="7" fill="#F2A33A"/>' +
          '<circle cx="260" cy="94" r="6" fill="#F2A33A"/>' +
          '<rect x="108" y="18" width="104" height="22" rx="11" fill="rgba(242,163,58,0.18)" stroke="rgba(242,163,58,0.5)"/>' +
          '<text x="160" y="33" text-anchor="middle" fill="#F2A33A" font-size="11" font-weight="700">20:30 · 5곳 점등</text>' +
        '</svg>'
      );
    }
    if (kind === 'route') {
      return (
        '<svg class="tour-svg" viewBox="0 0 320 148" aria-hidden="true">' +
          '<rect width="320" height="148" rx="12" fill="#13161D"/>' +
          '<g stroke="rgba(255,255,255,0.09)" stroke-width="6" stroke-linecap="round">' +
            '<path d="M26 116 H294"/><path d="M26 68 H294"/><path d="M92 22 V132"/><path d="M220 22 V132"/>' +
          '</g>' +
          '<path class="tour-path" d="M56 116 H152 V68 H248 V40" fill="none" stroke="rgba(242,163,58,0.28)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<path class="tour-path" d="M56 116 H152 V68 H248 V40" fill="none" stroke="#F2A33A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<circle cx="56" cy="116" r="7" fill="#FFFFFF" stroke="#F2A33A" stroke-width="3"/>' +
          '<circle cx="248" cy="40" r="8" fill="#F2A33A" stroke="#FFFFFF" stroke-width="2.5"/>' +
          '<rect x="116" y="79" width="100" height="22" rx="11" fill="#1B1E24" stroke="rgba(242,163,58,0.6)"/>' +
          '<text x="166" y="94" text-anchor="middle" fill="#F3F2EE" font-size="11" font-weight="600">길 따라 155m · 2분</text>' +
        '</svg>'
      );
    }
    if (kind === 'course') {
      return (
        '<svg class="tour-svg" viewBox="0 0 320 148" aria-hidden="true">' +
          '<rect width="320" height="148" rx="12" fill="#13161D"/>' +
          '<path d="M48 106 L104 62 L166 94 L218 46 L272 84" fill="none" stroke="rgba(242,163,58,0.32)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<path d="M48 106 L104 62 L166 94 L218 46 L272 84" fill="none" stroke="#F2A33A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<g font-size="11" font-weight="700" text-anchor="middle">' +
            '<circle cx="48" cy="106" r="13" fill="#F2A33A" stroke="#13161D" stroke-width="2.5"/><text x="48" y="110" fill="#1D1D1F">1</text>' +
            '<circle cx="104" cy="62" r="13" fill="#F2A33A" stroke="#13161D" stroke-width="2.5"/><text x="104" y="66" fill="#1D1D1F">2</text>' +
            '<circle cx="166" cy="94" r="13" fill="#F2A33A" stroke="#13161D" stroke-width="2.5"/><text x="166" y="98" fill="#1D1D1F">3</text>' +
            '<circle cx="218" cy="46" r="13" fill="#F2A33A" stroke="#13161D" stroke-width="2.5"/><text x="218" y="50" fill="#1D1D1F">4</text>' +
            '<circle cx="272" cy="84" r="13" fill="#F2A33A" stroke="#13161D" stroke-width="2.5"/><text x="272" y="88" fill="#1D1D1F">5</text>' +
          '</g>' +
        '</svg>'
      );
    }
    return (
      '<svg class="tour-svg" viewBox="0 0 320 148" aria-hidden="true">' +
        '<rect width="320" height="148" rx="12" fill="#13161D"/>' +
        '<path d="M46 106 H156 V54 H268" fill="none" stroke="rgba(242,163,58,0.24)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M46 106 H156 V54 H268" fill="none" stroke="#F2A33A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="156" cy="76" r="16" fill="rgba(242,163,58,0.26)" class="tour-pulse"/>' +
        '<circle cx="156" cy="76" r="7" fill="#F2A33A" stroke="#FFFFFF" stroke-width="2.5"/>' +
        '<rect x="196" y="20" width="96" height="24" rx="12" fill="rgba(242,163,58,0.18)" stroke="rgba(242,163,58,0.55)"/>' +
        '<text x="244" y="36" text-anchor="middle" fill="#F2A33A" font-size="11" font-weight="700">카페 A 도착!</text>' +
        '<rect x="34" y="114" width="128" height="22" rx="11" fill="#1B1E24" stroke="rgba(255,255,255,0.14)"/>' +
        '<text x="98" y="129" text-anchor="middle" fill="#F3F2EE" font-size="11">연무장9길 우회전 · 45m</text>' +
      '</svg>'
    );
  }

  let dialog = null;
  let stepIdx = 0;

  function markSeen() {
    try { window.localStorage.setItem(STORAGE_KEY, '1'); } catch (e) { /* 저장 불가 시 무시 */ }
  }
  function hasSeen() {
    try { return window.localStorage.getItem(STORAGE_KEY) === '1'; } catch (e) { return false; }
  }

  function buildDialog() {
    if (dialog) return dialog;
    const d = document.createElement('dialog');
    d.className = 'tour-dialog';
    d.setAttribute('closedby', 'any');
    d.setAttribute('aria-labelledby', 'tour-heading');

    const top = document.createElement('div');
    top.className = 'tour-top';
    const badge = document.createElement('span');
    badge.className = 'tour-badge';
    const counter = document.createElement('span');
    counter.className = 'tour-counter num';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tour-close';
    closeBtn.setAttribute('aria-label', '안내 닫기');
    closeBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    closeBtn.addEventListener('click', () => close());
    top.append(badge, counter, closeBtn);

    const art = document.createElement('div');
    art.className = 'tour-art';

    const title = document.createElement('h1');
    title.id = 'tour-heading';
    title.className = 'tour-title';

    const body = document.createElement('p');
    body.className = 'tour-body';

    const tips = document.createElement('ul');
    tips.className = 'tour-tips';

    const dots = document.createElement('div');
    dots.className = 'tour-dots';
    dots.setAttribute('role', 'tablist');
    dots.setAttribute('aria-label', '안내 단계');
    const dotBtns = STEPS.map((s, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tour-dot';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-label', (idx + 1) + '단계: ' + s.title);
      b.addEventListener('click', () => render(idx));
      dots.append(b);
      return b;
    });

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'tour-btn tour-btn-ghost';
    skipBtn.textContent = '건너뛰기';
    skipBtn.addEventListener('click', () => close());

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'tour-btn tour-btn-soft';
    prevBtn.textContent = '이전';
    prevBtn.addEventListener('click', () => { if (stepIdx > 0) render(stepIdx - 1); });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'tour-btn tour-btn-main';
    nextBtn.setAttribute('autofocus', '');
    nextBtn.addEventListener('click', () => {
      if (stepIdx < STEPS.length - 1) render(stepIdx + 1);
      else close();
    });

    const foot = document.createElement('div');
    foot.className = 'tour-foot';
    const navBtns = document.createElement('div');
    navBtns.className = 'tour-nav-btns';
    navBtns.append(prevBtn, nextBtn);
    foot.append(skipBtn, navBtns);

    const card = document.createElement('div');
    card.className = 'tour-card';
    card.append(top, art, title, body, tips, dots, foot);
    d.append(card);

    // 좌/우 화살표 키로 단계 이동 (Esc는 네이티브 <dialog>에 맡긴다)
    d.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' && stepIdx < STEPS.length - 1) { e.preventDefault(); render(stepIdx + 1); }
      else if (e.key === 'ArrowLeft' && stepIdx > 0) { e.preventDefault(); render(stepIdx - 1); }
    });

    // Safari 등 closedBy 미지원 브라우저를 위한 바깥 클릭 닫기 폴백
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let downOut = false;
      d.addEventListener('pointerdown', (e) => { downOut = outside(e); });
      d.addEventListener('pointerup', (e) => { if (downOut && outside(e)) close(); });
    }

    d.addEventListener('close', () => {
      markSeen();
      d.returnValue = '';
    });

    function render(idx) {
      stepIdx = Math.max(0, Math.min(STEPS.length - 1, idx));
      const s = STEPS[stepIdx];
      badge.textContent = s.badge;
      counter.textContent = (stepIdx + 1) + ' / ' + STEPS.length;
      art.innerHTML = artMarkup(s.art);
      title.textContent = s.title;
      body.textContent = s.body;
      tips.replaceChildren(...s.tips.map((t) => {
        const li = document.createElement('li');
        li.textContent = t;
        return li;
      }));
      dotBtns.forEach((b, i) => {
        const on = i === stepIdx;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      prevBtn.hidden = stepIdx === 0;
      skipBtn.hidden = stepIdx === STEPS.length - 1;
      nextBtn.textContent = stepIdx === STEPS.length - 1 ? '바로 체험하기' : '다음';
    }

    d.__render = render;
    document.body.appendChild(d);
    dialog = d;
    return d;
  }

  function open(startIndex) {
    if (typeof document === 'undefined') return;
    const d = buildDialog();
    d.__render(typeof startIndex === 'number' ? startIndex : 0);
    if (d.open) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  }

  function close() {
    markSeen();
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  }

  function maybeAutoOpen(opts) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false;
    const o = opts || {};
    if (o.present || o.guestRoom) return false;
    if (window.location && /[?&]notour=1/.test(window.location.search || '')) return false;
    if (hasSeen()) return false;
    open(0);
    return true;
  }

  // 상단 헤더에 들어가는 '사용법' 버튼 생성
  function button() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'top-btn top-tour';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-label', '사용법 안내 열기');
    btn.innerHTML =
      '<svg class="icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
        '<path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.8c0 1.6-2.4 2-2.4 3.4M12 17h.01" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>' +
      '<span class="top-btn-text" aria-hidden="true">사용법</span>';
    btn.addEventListener('click', () => open(0));
    return btn;
  }

  A.tour = { STEPS, open, close, maybeAutoOpen, button, hasSeen, markSeen };
  if (typeof module !== 'undefined') module.exports = A.tour;
})(globalThis.Alley = globalThis.Alley || {});
