// 20시 30분 점등 결과 화면의 도보 길안내 시뮬레이터 & 야간 점등 코스 UI
(function (A) {
  'use strict';

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'text') el.textContent = v;
        else if (k === 'on') Object.keys(v).forEach((ev) => el.addEventListener(ev, v[ev]));
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    kids.flat().forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      el.append(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function resultWidgets() {
    let walker = null;
    let walkerKey = '';
    let activeMode = ''; // 'shop' | 'course'
    let courseOn = false;
    let currentCourse = null;
    let currentCourseKey = '';
    let lastShopRoute = null;
    let lastShopLabel = '';

    // ---------- 1) 도보 길안내 시뮬레이터 카드 ----------
    const hudIcon = h('span', { class: 'nav-hud-ico', 'aria-hidden': 'true' });
    const hudMain = h('p', { class: 'nav-hud-main' });
    const hudSub = h('p', { class: 'nav-hud-sub num' });
    const hudHead = h('div', { class: 'nav-hud-head' },
      hudIcon,
      h('div', { class: 'nav-hud-copy' }, hudMain, hudSub));

    const progFill = h('div', { class: 'nav-prog-fill' });
    const progTrack = h('div', { class: 'nav-prog', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', 'aria-label': '도보 이동 진행률' }, progFill);

    const playBtn = h('button', { type: 'button', class: 'nav-ctl nav-ctl-primary', text: '일시정지' });
    const speedBtn = h('button', { type: 'button', class: 'nav-ctl', text: '1x 속도' });
    const replayBtn = h('button', { type: 'button', class: 'nav-ctl', text: '처음부터' });
    const ctlRow = h('div', { class: 'nav-ctls' }, playBtn, speedBtn, replayBtn);

    const stepsList = h('ol', { class: 'nav-steps' });
    const stepsFold = h('details', { class: 'nav-steps-fold', open: true },
      h('summary', { class: 'nav-steps-sum', text: '단계별 골목 길안내' }),
      stepsList);

    const arriveNote = h('p', { class: 'nav-arrive-note', hidden: true });
    const walkEl = h('section', { class: 'nav-sim', 'aria-label': '도보 길안내', hidden: true },
      h('div', { class: 'nav-sim-top' },
        h('span', { class: 'nav-badge', text: '성수 골목 도보 안내' }),
        h('span', { class: 'nav-mode-tag' })),
      hudHead, progTrack, ctlRow, arriveNote, stepsFold);
    const modeTag = walkEl.querySelector('.nav-mode-tag');

    function stopWalker() {
      if (walker) { walker.destroy(); walker = null; }
      walkerKey = '';
      if (A.way && A.way.setWalker) A.way.setWalker(null);
    }

    function renderWalkerSnap(snap, route, titleLabel) {
      const step = snap.step || (route.steps && route.steps[0]);
      if (A.way && A.way.turnSvg) {
        hudIcon.replaceChildren(A.way.turnSvg(snap.arrived ? 'arrive' : (step ? step.kind : 'straight')));
      }
      hudMain.textContent = snap.arrived
        ? (titleLabel ? titleLabel + ' 앞에 도착했어요' : '목적지에 도착했어요')
        : (step ? step.text : '경로를 따라 이동해요');
      hudSub.textContent = snap.arrived
        ? '총 ' + route.metres + 'm 이동 완료'
        : '남은 거리 ' + snap.remainingMetres + 'm · 걸어서 약 ' + snap.remainingMinutes + '분';

      const pct = Math.round(snap.progress * 100);
      progFill.style.transform = 'scaleX(' + (pct / 100) + ')';
      progTrack.setAttribute('aria-valuenow', String(pct));

      playBtn.textContent = snap.arrived ? '다시 걷기' : snap.playing ? '일시정지' : '계속 걷기';
      speedBtn.textContent = snap.speed + 'x 속도';
      arriveNote.hidden = !snap.arrived;
      if (snap.arrived) {
        arriveNote.textContent = activeMode === 'course'
          ? '점등된 골목 가게 코스를 모두 둘러봤어요.'
          : '가게 앞에 도착했어요. 아래 단추에서 방문을 기록해 보세요.';
      }

      const items = stepsList.children;
      for (let i = 0; i < items.length; i += 1) {
        items[i].classList.toggle('is-active', i === snap.stepIndex && !snap.arrived);
        items[i].classList.toggle('is-done', i < snap.stepIndex || snap.arrived);
      }

      if (A.way && A.way.setWalker) {
        A.way.setWalker({ x: snap.x, y: snap.y, deg: snap.deg, progress: snap.progress });
      }
    }

    function startWalker(key, route, titleLabel, mode, autoPlay) {
      if (!A.nav || !route || !route.points || route.points.length < 2) return;
      stopWalker();
      walkerKey = key;
      activeMode = mode;
      modeTag.textContent = mode === 'course' ? '점등 코스 투어' : '실제 도로 경로';

      stepsList.replaceChildren(...(route.steps || []).map((st) => {
        const ico = A.way && A.way.turnSvg ? A.way.turnSvg(st.kind) : null;
        return h('li', { class: 'nav-step-row' }, ico, h('span', { class: 'nav-step-text', text: st.text }));
      }));

      walker = A.nav.createWalker(route, {
        speed: 1,
        onUpdate: (snap) => renderWalkerSnap(snap, route, titleLabel),
        onArrive: (snap) => renderWalkerSnap(snap, route, titleLabel)
      });

      walkEl.hidden = false;
      renderWalkerSnap(walker.snapshot(), route, titleLabel);
      if (autoPlay && !reducedMotion()) walker.play();
    }

    playBtn.addEventListener('click', () => {
      if (!walker) return;
      walker.toggle();
    });
    speedBtn.addEventListener('click', () => {
      if (!walker) return;
      const cur = walker.snapshot().speed;
      walker.setSpeed(cur === 1 ? 2 : 1);
    });
    replayBtn.addEventListener('click', () => {
      if (!walker) return;
      walker.reset();
      if (!reducedMotion()) walker.play();
    });

    // ---------- 2) 야간 점등 코스 추천 카드 ----------
    const courseTitle = h('h2', { class: 'h3 nav-course-title', text: '오늘 밤 점등 코스 추천' });
    const courseMeta = h('p', { class: 'nav-course-meta num' });
    const courseToggle = h('button', { type: 'button', class: 'nav-course-btn', text: '지도에 코스 경로 보기' });
    const courseWalkBtn = h('button', { type: 'button', class: 'nav-course-btn nav-course-walk', text: '코스 따라 걷기' });
    const courseList = h('ol', { class: 'nav-course-list' });
    const courseEl = h('section', { class: 'nav-course', 'aria-label': '오늘 밤 점등 코스 추천', hidden: true },
      h('div', { class: 'nav-course-head' },
        h('div', { class: 'nav-course-titles' }, courseTitle, courseMeta)),
      h('div', { class: 'nav-course-actions' }, courseToggle, courseWalkBtn),
      courseList);

    function syncCourseToggle() {
      courseToggle.textContent = courseOn ? '코스 경로 숨기기' : '지도에 코스 경로 보기';
      courseToggle.classList.toggle('is-on', courseOn);
      courseToggle.setAttribute('aria-pressed', courseOn ? 'true' : 'false');
      if (A.way && A.way.setCourse) A.way.setCourse(courseOn ? currentCourse : null);
    }

    courseToggle.addEventListener('click', () => {
      if (!currentCourse) return;
      courseOn = !courseOn;
      syncCourseToggle();
    });

    courseWalkBtn.addEventListener('click', () => {
      if (!currentCourse || !currentCourse.points || currentCourse.points.length < 2) return;
      courseOn = true;
      syncCourseToggle();
      // 코스 전체를 하나의 연속 경로로 변환해 걷기 시뮬레이션 실행
      const courseSteps = [{
        kind: 'start',
        text: (currentCourse.start.name || '출발지') + '에서 점등 코스 출발',
        distAt: 0
      }];
      let acc = 0;
      currentCourse.stops.forEach((s) => {
        acc += s.route ? s.route.exactMetres : s.legMetres;
        courseSteps.push({
          kind: s.order === currentCourse.stops.length ? 'arrive' : 'straight',
          text: s.order + '차 ' + s.label + ' (' + s.legMetres + 'm · 약 ' + s.legMinutes + '분)',
          distAt: Math.max(0, acc - 10)
        });
      });
      const pseudoRoute = {
        points: currentCourse.points,
        metres: currentCourse.totalMetres,
        minutes: currentCourse.totalMinutes,
        steps: courseSteps
      };
      startWalker('course|' + currentCourseKey, pseudoRoute, '점등 코스 완주', 'course', true);
      if (walkEl.scrollIntoView) walkEl.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    });

    function update(st, view, j) {
      const lit = !!(j && j.lit && j.open && j.open.length);
      if (!lit || !A.nav || !A.way) {
        walkEl.hidden = true;
        courseEl.hidden = true;
        stopWalker();
        if (courseOn) { courseOn = false; if (A.way && A.way.setCourse) A.way.setCourse(null); }
        return;
      }

      const start = A.way.startOf(st);
      const spots = A.way.spotsOf(st);
      const myShopId = st.pledges ? st.pledges[view.visitor] : null;
      const myOpen = myShopId && j.open.indexOf(myShopId) >= 0;

      // 1) 야간 점등 코스 계산 (열린 가게 2곳 이상일 때)
      if (start && j.open.length >= 2) {
        const ck = JSON.stringify(st.place) + '|' + j.open.join(',') + '|' + (myOpen ? myShopId : '');
        if (ck !== currentCourseKey) {
          currentCourseKey = ck;
          const openList = j.open.map((id) => {
            const shop = A.alley.shopOf(st, id);
            const sp = spots[id];
            if (!shop || !sp) return null;
            return { id, label: A.alley.label(shop), trade: shop.trade, x: sp.pinX ?? sp.x, y: sp.pinY ?? sp.y };
          }).filter(Boolean);
          currentCourse = openList.length >= 2
            ? A.nav.planCourse({ x: start.x, y: start.y, name: start.name || '출발지' }, openList, {
              mapData: A.maps && A.maps.seongsu,
              firstId: myOpen ? myShopId : null
            })
            : null;
          if (currentCourse) {
            courseMeta.textContent = currentCourse.stops.length + '곳 최적 도보 순회 · 길 따라 ' + currentCourse.totalMetres + 'm · 약 ' + currentCourse.totalMinutes + '분';
            courseList.replaceChildren(...currentCourse.stops.map((s) => {
              const isMine = s.id === myShopId;
              const fromWord = s.order === 1 ? (start.name || '출발지') + '에서' : '이전 가게에서';
              return h('li', { class: 'nav-course-stop' + (isMine ? ' is-mine' : '') },
                h('span', { class: 'nav-course-num num', text: String(s.order) }),
                h('div', { class: 'nav-course-info' },
                  h('span', { class: 'nav-course-name' },
                    s.label,
                    isMine ? h('span', { class: 'nav-course-pill', text: '내 예약' }) : null),
                  h('span', { class: 'nav-course-leg num', text: fromWord + ' 길 따라 ' + s.legMetres + 'm · 약 ' + s.legMinutes + '분' })));
            }));
          }
          if (courseOn && A.way.setCourse) A.way.setCourse(currentCourse);
        }
        courseEl.hidden = !currentCourse;
      } else {
        courseEl.hidden = true;
      }

      // 2) '지금 가요' 눌렀을 때(visit.step === 'left') 자동으로 내 예약 가게까지 실제 골목 도보 시뮬레이션 시작
      const visitStep = st.visit ? st.visit.step : '';
      const visitId = st.visit ? st.visit.id : myShopId;
      if (visitStep === 'left' && visitId && j.open.indexOf(visitId) >= 0) {
        const info = A.way.infoFor(st, visitId);
        const shopObj = A.alley.shopOf(st, visitId);
        const label = shopObj ? A.alley.label(shopObj) : '';
        const wk = 'shop|' + visitId + '|' + (info ? info.metres : 0);
        if (info && info.points && info.points.length >= 2) {
          lastShopRoute = info;
          lastShopLabel = label;
          if (walkerKey !== wk && activeMode !== 'course') {
            startWalker(wk, info, label, 'shop', true);
            if (typeof requestAnimationFrame === 'function') {
              requestAnimationFrame(() => {
                if (!walkEl.hidden && walkEl.scrollIntoView) walkEl.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
              });
            }
          }
          walkEl.hidden = false;
        }
      } else if (activeMode === 'shop') {
        // 도착(here)하거나 취소된 경우 단일 가게 워커 정리
        stopWalker();
        walkEl.hidden = true;
      }
    }

    function clear() {
      stopWalker();
      if (courseOn) {
        courseOn = false;
        syncCourseToggle();
      }
      walkEl.hidden = true;
      activeMode = '';
    }

    return { walkEl, courseEl, update, clear };
  }

  A.navUi = { resultWidgets };
  if (typeof module !== 'undefined') module.exports = A.navUi;
})(globalThis.Alley = globalThis.Alley || {});
