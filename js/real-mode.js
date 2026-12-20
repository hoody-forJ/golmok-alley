// 성수 실제 지도 모드 (OpenStreetMap 실제 성수동 매장 700+곳 탐색 · 도보 길안내 · 야간 코스 빌더 · 밤 희망 기록)
// - 제휴·협의 전 실제 매장에 가짜 예약/연장영업을 표시하지 않고, 위치 탐색·실제 골목길 네비게이션·외부 지도 영업시간 확인·야간 수요 희망 기록에 집중한다.
// - 시연 모드(가상 가게 A~H)와 헤더 토글로 즉시 전환하며 시연 모드의 상태·테스트를 전혀 건드리지 않는다.
(function (A) {
  'use strict';

  const WISH_KEY = 'golmok-real-wishes-v1';
  const MAX_COURSE = 5;
  const MAX_PINS = 14;
  const MAX_LIST = 36;

  const STATIONS = [
    { id: 'seongsu', name: '성수역', x: 0, y: 0 },
    { id: 'ttukseom', name: '뚝섬역', x: -768, y: -296 },
    { id: 'seoulforest', name: '서울숲역', x: -1004, y: 108 }
  ];

  const CATEGORIES = [
    { id: 'all', label: '전체' },
    { id: 'cafe', label: '카페' },
    { id: 'dessert', label: '디저트' },
    { id: 'food', label: '식당' },
    { id: 'bar', label: '바·펍' },
    { id: 'goods', label: '소품·서점' }
  ];

  const CAT_LABEL = {
    cafe: '카페',
    dessert: '디저트',
    food: '식당',
    bar: '바·펍',
    goods: '소품·서점'
  };

  const CAT_EMOJI_SVG = {
    cafe: 'M4.5 9h11v4.5a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5zM15.5 10.5h1.25a2.25 2.25 0 0 1 0 4.5H15.3M8.5 4.5v2M11.5 4.5v2M4.5 20.5h11',
    dessert: 'M3.5 12.5L18 6.5a2.5 2.5 0 0 1 2.5 2.5v10H3.5zM3.5 12.5h17M3.5 15.5h17',
    food: 'M3.5 11.5h17a8.5 8.5 0 0 1-5.5 7.95V20.5H9v-1.05A8.5 8.5 0 0 1 3.5 11.5zM9.5 8.5l2-5M13 8.5l3.5-4.5',
    bar: 'M6 4.5h12l-5 7v7h3.5M12 18.5H8.5M7.5 8h9',
    goods: 'M5 8.5h14l1 12H4zM9 11V7a3 3 0 0 1 6 0v4'
  };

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

  function catSvg(cat, cls) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', cls || 'real-ico');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', CAT_EMOJI_SVG[cat] || CAT_EMOJI_SVG.cafe);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '1.7');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.append(p);
    return svg;
  }

  // ---------- 순수 계산 함수 (테스트 가능) ----------
  function allPois() {
    return (A.pois && A.pois.seongsu && A.pois.seongsu.pois) || [];
  }

  function filterPois(pois, opts) {
    const o = opts || {};
    const cx = o.cx || 0;
    const cy = o.cy || 0;
    const r = o.radius || 300;
    const cat = o.category || 'all';
    const q = (o.query || '').trim().toLowerCase();
    const localOnly = !!o.localOnly;
    const wishOnly = !!o.wishOnly;
    const wishes = o.wishes || new Set();

    const list = [];
    for (let i = 0; i < pois.length; i += 1) {
      const p = pois[i];
      if (localOnly && p.ch) continue;
      if (cat !== 'all' && p.c !== cat) continue;
      if (wishOnly && !wishes.has(p.id)) continue;

      const d = Math.hypot(p.x - cx, p.y - cy);
      let rank = 0;
      if (q) {
        const nameLow = p.n.toLowerCase();
        const stLow = (p.st || '').toLowerCase();
        const cuLow = (p.cu || '').toLowerCase();
        const catLow = (CAT_LABEL[p.c] || '').toLowerCase();
        if (nameLow === q) rank = 3;
        else if (nameLow.startsWith(q)) rank = 2;
        else if (nameLow.includes(q) || stLow.includes(q) || cuLow.includes(q) || catLow.includes(q)) rank = 1;
        else continue;
      } else if (!wishOnly && d > r) {
        continue;
      }
      list.push({ poi: p, dist: d, rank });
    }

    list.sort((a, b) => (b.rank - a.rank) || (a.dist - b.dist));
    return list;
  }

  function autoRecommendCourse(pois, center, radius, opts) {
    const o = opts || {};
    const localOnly = o.localOnly !== false;
    const searchR = Math.max(radius || 300, 350);
    const nearby = filterPois(pois, { cx: center.x, cy: center.y, radius: searchR, localOnly });
    const picked = [];
    const usedIds = new Set();

    function pickBest(cats, minGapFromPrev) {
      for (let i = 0; i < nearby.length; i += 1) {
        const p = nearby[i].poi;
        if (usedIds.has(p.id) || !cats.includes(p.c)) continue;
        if (picked.length && minGapFromPrev) {
          const prev = picked[picked.length - 1];
          if (Math.hypot(p.x - prev.x, p.y - prev.y) < minGapFromPrev) continue;
        }
        picked.push(p);
        usedIds.add(p.id);
        return true;
      }
      return false;
    }

    // 1차 식당 -> 2차 카페/디저트 -> 3차 바·펍/소품·서점 (가깝되 너무 붙어있지 않은 실제 조합)
    pickBest(['food'], 0);
    if (!pickBest(['cafe', 'dessert'], 60)) pickBest(['cafe', 'dessert'], 0);
    if (!pickBest(['bar', 'goods'], 60)) {
      if (!pickBest(['bar', 'goods'], 0)) pickBest(['dessert', 'cafe', 'food'], 50);
    }

    if (picked.length < 2 || !A.nav) return null;
    return A.nav.planCourse(
      { x: center.x, y: center.y, name: center.name || '출발지' },
      picked.map((p) => ({ id: p.id, label: p.n, trade: p.c, x: p.x, y: p.y })),
      { mapData: A.maps && A.maps.seongsu }
    );
  }

  function externalUrls(poi) {
    const q = encodeURIComponent('성수 ' + poi.n);
    return {
      naver: 'https://map.naver.com/p/search/' + q,
      kakao: 'https://map.kakao.com/?q=' + q
    };
  }

  // ---------- 런타임 상태 & 마운트 ----------
  let active = false;
  let hostEnv = null;
  let toggleEl = null;
  let btnDemo = null;
  let btnReal = null;
  let panelEl = null;
  let captionEl = null;
  let realPins = new Map();
  let centreEl = null;
  let walker = null;

  const state = {
    cx: 0,
    cy: 0,
    stationName: '성수역',
    radius: 300,
    category: 'all',
    query: '',
    localOnly: true,
    wishOnly: false,
    nightMap: false,
    selectedId: null,
    courseIds: [],
    coursePlan: null,
    wishes: loadWishes()
  };

  function loadWishes() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(WISH_KEY) || '[]');
      return new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []);
    } catch (e) {
      return new Set();
    }
  }
  function saveWishes() {
    try { window.localStorage.setItem(WISH_KEY, JSON.stringify([...state.wishes])); } catch (e) { /* 무시 */ }
  }

  const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function stationAt(x, y) {
    const found = STATIONS.find((s) => Math.hypot(s.x - x, s.y - y) < 30);
    return found ? found.name : '';
  }

  function stopWalker() {
    if (walker) { walker.destroy(); walker = null; }
    if (A.way && A.way.setWalker) A.way.setWalker(null);
  }

  function poiById(id) {
    return allPois().find((p) => p.id === id) || null;
  }

  function routeToPoi(poi) {
    if (!poi || !A.nav) return null;
    return A.nav.findPath(
      { x: state.cx, y: state.cy },
      { x: poi.x, y: poi.y },
      { mapData: A.maps && A.maps.seongsu, fromName: state.stationName || '고른 자리', toName: poi.n }
    );
  }

  function rebuildCourse() {
    const shops = state.courseIds.map(poiById).filter(Boolean).map((p) => ({
      id: p.id, label: p.n, trade: p.c, x: p.x, y: p.y
    }));
    if (shops.length >= 2 && A.nav) {
      state.coursePlan = A.nav.planCourse(
        { x: state.cx, y: state.cy, name: state.stationName || '출발지' },
        shops,
        { mapData: A.maps && A.maps.seongsu }
      );
    } else {
      state.coursePlan = null;
    }
  }

  // ---------- 헤더 모드 전환 토글 ----------
  function toggleButton() {
    if (toggleEl) return toggleEl;
    btnDemo = h('button', {
      type: 'button',
      class: 'mode-opt is-on',
      role: 'tab',
      'aria-selected': 'true',
      text: '시연 모드',
      on: { click: () => setActive(false) }
    });
    btnReal = h('button', {
      type: 'button',
      class: 'mode-opt',
      role: 'tab',
      'aria-selected': 'false',
      text: '성수 실제 지도',
      on: { click: () => setActive(true) }
    });
    toggleEl = h('div', { class: 'mode-switch', role: 'tablist', 'aria-label': '지도 모드 선택' }, btnDemo, btnReal);
    return toggleEl;
  }

  function syncToggleUI() {
    if (!btnDemo || !btnReal) return;
    btnDemo.classList.toggle('is-on', !active);
    btnDemo.setAttribute('aria-selected', String(!active));
    btnReal.classList.toggle('is-on', active);
    btnReal.setAttribute('aria-selected', String(active));
  }

  // ---------- 실제 지도 핀 · 경로 · 카메라 동기화 ----------
  function clearRealPins() {
    if (!hostEnv || !hostEnv.ctl || !hostEnv.ctl.rawMap) return;
    const map = hostEnv.ctl.rawMap;
    realPins.forEach((_, id) => map.unpin(id));
    realPins.clear();
  }

  function syncMap(fitCamera) {
    if (!active || !hostEnv || !hostEnv.ctl || !hostEnv.ctl.rawMap) return;
    const map = hostEnv.ctl.rawMap;
    const pois = allPois();
    const filtered = filterPois(pois, {
      cx: state.cx,
      cy: state.cy,
      radius: state.radius,
      category: state.category,
      query: state.query,
      localOnly: state.localOnly,
      wishOnly: state.wishOnly,
      wishes: state.wishes
    });

    map.light(state.nightMap ? 'result' : 'pledge');
    map.inset(hostEnv.inset ? hostEnv.inset() : {});

    // 반경 원 및 시작점 배지
    const label = state.radius + 'm · 도보 약 ' + Math.max(1, Math.round(state.radius / 67)) + '분';
    map.ring({ x: state.cx, y: state.cy, r: state.radius, edit: true, label, max: 900 });

    if (!centreEl) {
      centreEl = h('span', { class: 'map-centre' }, h('span', { class: 'map-centre-dot' }), h('span', { class: 'st-badge', 'aria-hidden': 'true' }));
    }
    const line = state.stationName && A.map && A.map.lineOf ? A.map.lineOf(state.stationName) : null;
    centreEl.classList.toggle('is-station', !!line);
    if (line) {
      const b = centreEl.querySelector('.st-badge');
      b.style.setProperty('--line', line.colour);
      b.textContent = line.mark;
      b.classList.toggle('is-ring', !line.mark);
    }
    map.here(centreEl);

    // 핀에 띄울 매장 집합: 선택된 매장 + 코스 매장 + (코스 활성 시 최대 8곳, 탐색 시 최대 MAX_PINS)
    const pinLimit = state.coursePlan ? Math.max(state.courseIds.length + 3, 7) : MAX_PINS;
    const pinMap = new Map();
    if (state.selectedId) {
      const sp = poiById(state.selectedId);
      if (sp) pinMap.set(sp.id, sp);
    }
    state.courseIds.forEach((cid) => {
      const cp = poiById(cid);
      if (cp) pinMap.set(cp.id, cp);
    });
    for (let i = 0; i < filtered.length && pinMap.size < pinLimit; i += 1) {
      const p = filtered[i].poi;
      if (!pinMap.has(p.id)) pinMap.set(p.id, p);
    }

    const keepIds = new Set();
    let idx = 0;
    pinMap.forEach((p) => {
      const pinKey = 'real:' + p.id;
      keepIds.add(pinKey);
      let el = realPins.get(pinKey);
      if (!el) {
        el = h('button', {
          type: 'button',
          class: 'pin pin-real is-cat-' + p.c,
          'data-id': p.id,
          on: { click: () => selectPoi(p.id, true) }
        },
          h('span', { class: 'pin-real-ico' }, catSvg(p.c, 'real-pin-svg')),
          h('span', { class: 'pin-real-name', text: p.n }),
          h('span', { class: 'pin-post' }),
          h('span', { class: 'pin-foot' }));
        realPins.set(pinKey, el);
      }
      const isSel = state.selectedId === p.id;
      const cIdx = state.courseIds.indexOf(p.id);
      const isWish = state.wishes.has(p.id);
      el.classList.toggle('is-sel', isSel);
      el.classList.toggle('is-course', cIdx >= 0);
      el.classList.toggle('is-wish', isWish);
      el.setAttribute('aria-label', p.n + ' (' + (CAT_LABEL[p.c] || '') + ')');
      const rank = isSel ? -30 : cIdx >= 0 ? -15 + cIdx : isWish ? -5 : idx + 2;
      map.pin(pinKey, el, p.x, p.y, { rank, must: isSel || cIdx >= 0 || idx < 6, w: 124, h: 30 });
      idx += 1;
    });

    realPins.forEach((_, pinKey) => {
      if (!keepIds.has(pinKey)) {
        map.unpin(pinKey);
        realPins.delete(pinKey);
      }
    });

    // 코스 경로 / 선택된 매장 도로 경로 표시
    if (A.way && A.way.setCourse) A.way.setCourse(state.coursePlan);
    if (state.coursePlan) {
      map.glow(state.coursePlan.stops.map((s) => ({ x: s.x, y: s.y })));
    } else if (state.selectedId) {
      const sp = poiById(state.selectedId);
      map.glow(sp ? [{ x: sp.x, y: sp.y }] : []);
    } else {
      map.glow([]);
    }

    if (state.selectedId) {
      const sp = poiById(state.selectedId);
      const r = sp ? routeToPoi(sp) : null;
      if (r) {
        const lbl = (r.kind === 'street' ? '길 따라 ' : '직선 ') + r.metres + 'm · ' + r.minutes + '분';
        map.way({
          key: 'real|' + state.cx + ',' + state.cy + '|' + sp.id + '|' + r.metres,
          x0: state.cx,
          y0: state.cy,
          x1: sp.x,
          y1: sp.y,
          points: r.points,
          label: lbl,
          kind: r.kind
        });
      } else map.way(null);
    } else {
      map.way(null);
    }

    if (fitCamera) {
      if (state.coursePlan && state.coursePlan.stops.length) {
        const xs = state.coursePlan.stops.map((s) => s.x).concat([state.cx]);
        const ys = state.coursePlan.stops.map((s) => s.y).concat([state.cy]);
        map.fit({ x0: Math.min(...xs) - 40, y0: Math.min(...ys) - 40, x1: Math.max(...xs) + 40, y1: Math.max(...ys) + 40 }, 360, 46);
      } else {
        const rFit = Math.max(state.radius, 180);
        map.fit({ x0: state.cx - rFit, y0: state.cy - rFit, x1: state.cx + rFit, y1: state.cy + rFit }, 360, 22);
      }
    }
  }

  // ---------- 실제 성수 패널 UI ----------
  let uiRefs = null;

  function buildPanel() {
    if (panelEl) return panelEl;

    const notice = h('p', { class: 'real-notice' },
      h('strong', { text: 'OpenStreetMap 실제 성수동 매장' }),
      ' · 아직 협의·제휴 전 매장이라 예약/연장영업을 보증하지 않아요. 실제 위치 탐색, 골목길 도보 안내, 야간 희망 기록으로 활용해 보세요.');

    // 역 + 반경 + 밤 지도 전환
    const stationBtns = STATIONS.map((s) => h('button', {
      type: 'button',
      class: 'real-chip',
      'data-station': s.id,
      text: s.name,
      on: {
        click: () => {
          stopWalker();
          state.cx = s.x;
          state.cy = s.y;
          state.stationName = s.name;
          rebuildCourse();
          renderPanel();
          syncMap(true);
        }
      }
    }));

    const radBtns = [150, 300, 500].map((r) => h('button', {
      type: 'button',
      class: 'real-chip real-chip-sm num',
      'data-r': r,
      text: r + 'm',
      on: {
        click: () => {
          state.radius = r;
          renderPanel();
          syncMap(true);
        }
      }
    }));

    const nightBtn = h('button', {
      type: 'button',
      class: 'real-chip real-chip-night',
      text: '밤 지도',
      on: {
        click: () => {
          state.nightMap = !state.nightMap;
          renderPanel();
          syncMap(false);
        }
      }
    });

    const locRow = h('div', { class: 'real-row-wrap' },
      h('div', { class: 'real-chip-group', role: 'group', 'aria-label': '출발 역' }, stationBtns),
      h('div', { class: 'real-chip-group', role: 'group', 'aria-label': '반경과 지도 밝기' }, radBtns, nightBtn));

    // 검색창 + 카테고리 칩 + 로컬/희망 필터
    const searchInput = h('input', {
      type: 'search',
      class: 'real-search-in',
      placeholder: '성수 실제 매장 검색 (예: 어니언, 소금빵, 쎈느)',
      'aria-label': '성수 실제 매장 검색'
    });
    const searchClear = h('button', {
      type: 'button',
      class: 'real-search-clear',
      text: '지우기',
      hidden: true,
      on: {
        click: () => {
          state.query = '';
          searchInput.value = '';
          renderPanel();
          syncMap(false);
        }
      }
    });
    searchInput.addEventListener('input', () => {
      state.query = searchInput.value;
      renderPanel();
      syncMap(false);
    });
    const searchBox = h('div', { class: 'real-search' }, searchInput, searchClear);

    const catBtns = CATEGORIES.map((c) => h('button', {
      type: 'button',
      class: 'real-chip',
      'data-cat': c.id,
      text: c.label,
      on: {
        click: () => {
          state.category = c.id;
          renderPanel();
          syncMap(false);
        }
      }
    }));

    const localToggle = h('button', {
      type: 'button',
      class: 'real-toggle',
      text: '로컬 매장만',
      on: {
        click: () => {
          state.localOnly = !state.localOnly;
          renderPanel();
          syncMap(false);
        }
      }
    });
    const wishToggle = h('button', {
      type: 'button',
      class: 'real-toggle',
      text: '밤 희망만',
      on: {
        click: () => {
          state.wishOnly = !state.wishOnly;
          renderPanel();
          syncMap(false);
        }
      }
    });

    // 도보 시뮬레이션 HUD (단일 매장 또는 코스 걷기 공용)
    const simTitle = h('p', { class: 'real-sim-main' });
    const simSub = h('p', { class: 'real-sim-sub num' });
    const simProgFill = h('div', { class: 'real-sim-fill' });
    const simPlay = h('button', { type: 'button', class: 'real-btn real-btn-amber', text: '일시정지' });
    const simSpeed = h('button', { type: 'button', class: 'real-btn', text: '1x 속도' });
    const simStop = h('button', { type: 'button', class: 'real-btn', text: '안내 닫기' });
    const simBox = h('section', { class: 'real-sim', 'aria-label': '실제 골목 도보 안내', hidden: true },
      h('div', { class: 'real-sim-head' },
        h('span', { class: 'real-sim-badge', text: '성수 골목 도보 안내' }),
        simStop),
      simTitle, simSub,
      h('div', { class: 'real-sim-track' }, simProgFill),
      h('div', { class: 'real-sim-ctls' }, simPlay, simSpeed));

    simPlay.addEventListener('click', () => { if (walker) walker.toggle(); });
    simSpeed.addEventListener('click', () => {
      if (!walker) return;
      walker.setSpeed(walker.snapshot().speed === 1 ? 2 : 1);
    });
    simStop.addEventListener('click', () => {
      stopWalker();
      simBox.hidden = true;
    });

    // 나만의 성수 야간 코스 빌더 카드
    const courseMeta = h('p', { class: 'real-course-meta num' });
    const courseChips = h('div', { class: 'real-course-chips' });
    const autoCourseBtn = h('button', {
      type: 'button',
      class: 'real-btn real-btn-amber',
      text: '저녁→카페→바 자동 추천',
      on: {
        click: () => {
          const plan = autoRecommendCourse(allPois(), { x: state.cx, y: state.cy, name: state.stationName }, state.radius, { localOnly: state.localOnly });
          if (!plan) return;
          stopWalker();
          simBox.hidden = true;
          state.courseIds = plan.stops.map((s) => s.id);
          state.coursePlan = plan;
          state.nightMap = true;
          state.selectedId = null;
          renderPanel();
          syncMap(true);
        }
      }
    });
    const walkCourseBtn = h('button', {
      type: 'button',
      class: 'real-btn',
      text: '코스 따라 걷기',
      hidden: true,
      on: {
        click: () => {
          if (!state.coursePlan) return;
          const steps = [{ kind: 'start', text: (state.stationName || '출발지') + '에서 야간 코스 출발', distAt: 0 }];
          let acc = 0;
          state.coursePlan.stops.forEach((s) => {
            acc += s.route ? s.route.exactMetres : s.legMetres;
            steps.push({ kind: s.order === state.coursePlan.stops.length ? 'arrive' : 'straight', text: s.order + '차 ' + s.label + ' (' + s.legMetres + 'm)', distAt: Math.max(0, acc - 10) });
          });
          launchWalker({ points: state.coursePlan.points, metres: state.coursePlan.totalMetres, steps }, '성수 야간 코스 완주');
        }
      }
    });
    const clearCourseBtn = h('button', {
      type: 'button',
      class: 'real-btn',
      text: '비우기',
      hidden: true,
      on: {
        click: () => {
          stopWalker();
          simBox.hidden = true;
          state.courseIds = [];
          state.coursePlan = null;
          renderPanel();
          syncMap(false);
        }
      }
    });
    const courseBox = h('section', { class: 'real-course', 'aria-label': '나만의 성수 야간 코스' },
      h('div', { class: 'real-course-top' },
        h('h2', { class: 'real-sec-title', text: '나만의 성수 야간 코스' }),
        courseMeta),
      h('div', { class: 'real-course-acts' }, autoCourseBtn, walkCourseBtn, clearCourseBtn),
      courseChips);

    // 선택된 실제 매장 상세 카드
    const detailEl = h('section', { class: 'real-detail', 'aria-label': '선택한 실제 매장 상세', hidden: true });

    // 매장 목록
    const countLine = h('p', { class: 'real-count fine' });
    const listEl = h('ul', { class: 'real-list' });

    const scrollWrap = h('div', { class: 'real-scroll' },
      notice, locRow, searchBox,
      h('div', { class: 'real-chip-group real-cats', role: 'group', 'aria-label': '업종 필터' }, catBtns),
      h('div', { class: 'real-toggles' }, localToggle, wishToggle),
      simBox, courseBox, detailEl, countLine, listEl);

    panelEl = h('div', { class: 'real-panel', hidden: true }, scrollWrap);
    uiRefs = {
      stationBtns, radBtns, nightBtn, searchInput, searchClear, catBtns, localToggle, wishToggle,
      simBox, simTitle, simSub, simProgFill, simPlay, simSpeed,
      courseMeta, courseChips, walkCourseBtn, clearCourseBtn,
      detailEl, countLine, listEl, scrollWrap
    };
    return panelEl;
  }

  function launchWalker(route, arriveTitle) {
    if (!A.nav || !route || !route.points || route.points.length < 2) return;
    stopWalker();
    const u = uiRefs;
    u.simBox.hidden = false;
    const renderSnap = (snap) => {
      const st = snap.step || (route.steps && route.steps[0]);
      u.simTitle.textContent = snap.arrived ? arriveTitle + '!' : (st ? st.text : '성수 골목길을 따라 이동해요');
      u.simSub.textContent = snap.arrived
        ? '총 ' + route.metres + 'm 이동 완료'
        : '남은 거리 ' + snap.remainingMetres + 'm · 걸어서 약 ' + snap.remainingMinutes + '분';
      u.simProgFill.style.transform = 'scaleX(' + snap.progress + ')';
      u.simPlay.textContent = snap.arrived ? '다시 걷기' : snap.playing ? '일시정지' : '계속 걷기';
      u.simSpeed.textContent = snap.speed + 'x 속도';
      if (A.way && A.way.setWalker) A.way.setWalker({ x: snap.x, y: snap.y, deg: snap.deg, progress: snap.progress });
    };
    walker = A.nav.createWalker(route, { speed: 1, onUpdate: renderSnap, onArrive: renderSnap });
    renderSnap(walker.snapshot());
    if (!reducedMotion()) walker.play();
    if (u.simBox.scrollIntoView) u.simBox.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  function toggleWish(id) {
    if (state.wishes.has(id)) state.wishes.delete(id);
    else state.wishes.add(id);
    saveWishes();
    renderPanel();
    syncMap(false);
  }

  function toggleCourseStop(id) {
    const idx = state.courseIds.indexOf(id);
    if (idx >= 0) state.courseIds.splice(idx, 1);
    else if (state.courseIds.length < MAX_COURSE) state.courseIds.push(id);
    rebuildCourse();
    renderPanel();
    syncMap(false);
  }

  function selectPoi(id, fromPin) {
    state.selectedId = id;
    renderPanel();
    syncMap(false);
    if (fromPin && uiRefs && uiRefs.detailEl && !uiRefs.detailEl.hidden) {
      uiRefs.detailEl.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
  }

  function renderDetail(poi) {
    const u = uiRefs;
    if (!poi) { u.detailEl.hidden = true; return; }
    u.detailEl.hidden = false;
    const r = routeToPoi(poi);
    const urls = externalUrls(poi);
    const isWish = state.wishes.has(poi.id);
    const inCourse = state.courseIds.indexOf(poi.id) >= 0;
    const fromName = state.stationName || '고른 자리';

    const stepsFold = r && r.steps && r.steps.length >= 2
      ? h('details', { class: 'real-steps-fold', open: true },
        h('summary', { class: 'real-steps-sum', text: '실제 골목길 턴바이턴 안내 (' + r.steps.length + '단계)' }),
        h('ol', { class: 'way-steps-list' }, r.steps.map((st) => h('li', { class: 'way-step-item is-' + st.kind },
          A.way && A.way.turnSvg ? A.way.turnSvg(st.kind) : null,
          h('span', { text: st.text })))))
      : null;

    u.detailEl.replaceChildren(
      h('div', { class: 'real-detail-head' },
        h('div', { class: 'real-detail-title' },
          h('span', { class: 'real-cat-tag is-cat-' + poi.c, text: CAT_LABEL[poi.c] || '' }),
          h('h3', { class: 'real-detail-name', text: poi.n }),
          poi.ch ? h('span', { class: 'real-chain-tag', text: '프랜차이즈' }) : h('span', { class: 'real-local-tag', text: '성수 로컬' })),
        h('button', {
          type: 'button',
          class: 'real-detail-close',
          'aria-label': '상세 닫기',
          text: '닫기',
          on: {
            click: () => {
              state.selectedId = null;
              renderPanel();
              syncMap(false);
            }
          }
        })),
      h('p', { class: 'real-detail-meta' },
        poi.st ? poi.st + ' · ' : '',
        poi.h ? 'OSM 등록 영업시간: ' + poi.h : '실제 오늘 밤 영업시간은 아래 외부 지도에서 확인해 주세요.'),
      r ? h('div', { class: 'real-route-bar' },
        h('span', { class: 'real-route-txt num', text: fromName + '에서 길 따라 ' + r.metres + 'm · 걸어서 약 ' + r.minutes + '분' }),
        h('button', {
          type: 'button',
          class: 'real-btn real-btn-amber',
          text: '도보 미리보기',
          on: { click: () => launchWalker(r, poi.n + ' 도착') }
        })) : null,
      stepsFold,
      h('div', { class: 'real-detail-acts' },
        h('button', {
          type: 'button',
          class: 'real-btn' + (isWish ? ' is-wished' : ''),
          text: isWish ? '♥ 밤 희망 기록됨' : '♡ 밤에도 가고 싶어요',
          on: { click: () => toggleWish(poi.id) }
        }),
        h('button', {
          type: 'button',
          class: 'real-btn' + (inCourse ? ' is-in-course' : ''),
          text: inCourse ? '코스에서 빼기' : '+ 코스에 담기',
          on: { click: () => toggleCourseStop(poi.id) }
        })),
      h('div', { class: 'real-ext-links' },
        h('a', { class: 'real-ext-link', href: urls.naver, target: '_blank', rel: 'noopener noreferrer', text: '네이버지도에서 영업시간·후기 보기 ↗' }),
        h('a', { class: 'real-ext-link', href: urls.kakao, target: '_blank', rel: 'noopener noreferrer', text: '카카오맵에서 보기 ↗' })),
      h('p', { class: 'real-wish-foot', text: '‘밤에도 가고 싶어요’는 실제 예약이 아니라 야간 방문 수요 신호를 이 기기에 기록하는 기능이에요.' })
    );
  }

  function renderPanel() {
    if (!uiRefs) return;
    const u = uiRefs;
    const pois = allPois();
    const filtered = filterPois(pois, {
      cx: state.cx,
      cy: state.cy,
      radius: state.radius,
      category: state.category,
      query: state.query,
      localOnly: state.localOnly,
      wishOnly: state.wishOnly,
      wishes: state.wishes
    });

    u.stationBtns.forEach((b) => b.classList.toggle('is-on', b.dataset.station && STATIONS.find((s) => s.id === b.dataset.station).name === state.stationName));
    u.radBtns.forEach((b) => b.classList.toggle('is-on', Number(b.dataset.r) === state.radius));
    u.nightBtn.classList.toggle('is-on', state.nightMap);
    u.nightBtn.textContent = state.nightMap ? '낮 지도' : '밤 지도';
    u.searchClear.hidden = !state.query;
    u.catBtns.forEach((b) => b.classList.toggle('is-on', b.dataset.cat === state.category));
    u.localToggle.classList.toggle('is-on', state.localOnly);
    u.localToggle.setAttribute('aria-pressed', String(state.localOnly));
    u.wishToggle.classList.toggle('is-on', state.wishOnly);
    u.wishToggle.setAttribute('aria-pressed', String(state.wishOnly));
    u.wishToggle.textContent = '밤 희망만 (' + state.wishes.size + ')';

    // 코스 요약
    u.walkCourseBtn.hidden = !state.coursePlan;
    u.clearCourseBtn.hidden = state.courseIds.length === 0;
    if (state.coursePlan) {
      u.courseMeta.textContent = state.coursePlan.stops.length + '곳 최적 도보 순회 · 길 따라 ' + state.coursePlan.totalMetres + 'm · 약 ' + state.coursePlan.totalMinutes + '분';
      u.courseChips.replaceChildren(...state.coursePlan.stops.map((s) => h('span', { class: 'real-c-chip' },
        h('span', { class: 'real-c-num num', text: String(s.order) }),
        h('span', { class: 'real-c-name', text: s.label }),
        h('button', { type: 'button', class: 'real-c-del', 'aria-label': s.label + ' 빼기', text: '×', on: { click: () => toggleCourseStop(s.id) } }))));
    } else if (state.courseIds.length === 1) {
      const one = poiById(state.courseIds[0]);
      u.courseMeta.textContent = '1곳 담겼어요. 1곳 이상 더 담으면 최적 경로를 이어 드려요.';
      u.courseChips.replaceChildren(one ? h('span', { class: 'real-c-chip' },
        h('span', { class: 'real-c-num num', text: '1' }),
        h('span', { class: 'real-c-name', text: one.n }),
        h('button', { type: 'button', class: 'real-c-del', 'aria-label': one.n + ' 빼기', text: '×', on: { click: () => toggleCourseStop(one.id) } })) : '');
    } else {
      u.courseMeta.textContent = '가게를 2~5곳 담거나 자동 추천을 눌러 성수 야간 동선을 짜 보세요.';
      u.courseChips.replaceChildren();
    }

    renderDetail(state.selectedId ? poiById(state.selectedId) : null);

    // 목록 요약 및 항목
    const scopeText = state.query
      ? '“' + state.query.trim() + '” 검색 결과 ' + filtered.length + '곳'
      : state.wishOnly
        ? '밤 희망 기록한 매장 ' + filtered.length + '곳'
        : (state.stationName || '선택 위치') + ' 반경 ' + state.radius + 'm 안 실제 매장 ' + filtered.length + '곳';
    u.countLine.textContent = scopeText + (filtered.length > MAX_LIST ? ' (가까운 ' + MAX_LIST + '곳 표시)' : '');

    const shown = filtered.slice(0, MAX_LIST);
    if (!shown.length) {
      u.listEl.replaceChildren(h('li', { class: 'real-empty', text: '조건에 맞는 매장이 없어요. 반경을 넓히거나 필터를 바꿔 보세요.' }));
      return;
    }

    u.listEl.replaceChildren(...shown.map(({ poi, dist }) => {
      const approxM = Math.max(5, Math.round(dist / 5) * 5);
      const approxMin = Math.max(1, Math.round(approxM / 67));
      const isSel = state.selectedId === poi.id;
      const isWish = state.wishes.has(poi.id);
      const inCourse = state.courseIds.indexOf(poi.id) >= 0;

      return h('li', { class: 'real-item' + (isSel ? ' is-sel' : '') },
        h('button', {
          type: 'button',
          class: 'real-item-main',
          on: { click: () => selectPoi(poi.id, false) }
        },
          h('span', { class: 'real-item-ico is-cat-' + poi.c }, catSvg(poi.c)),
          h('span', { class: 'real-item-body' },
            h('span', { class: 'real-item-name' },
              poi.n,
              poi.ch ? h('span', { class: 'real-mini-chain', text: '체인' }) : null),
            h('span', { class: 'real-item-sub num', text: (CAT_LABEL[poi.c] || '') + (poi.st ? ' · ' + poi.st : '') + ' · 약 ' + approxM + 'm (' + approxMin + '분)' }))),
        h('div', { class: 'real-item-acts' },
          h('button', {
            type: 'button',
            class: 'real-mini-btn' + (isWish ? ' is-wished' : ''),
            'aria-label': poi.n + ' 밤 희망',
            title: '밤에도 가고 싶어요',
            text: isWish ? '♥' : '♡',
            on: { click: () => toggleWish(poi.id) }
          }),
          h('button', {
            type: 'button',
            class: 'real-mini-btn' + (inCourse ? ' is-in-course' : ''),
            'aria-label': poi.n + (inCourse ? ' 코스에서 빼기' : ' 코스에 담기'),
            text: inCourse ? '✓ 코스' : '+ 코스',
            on: { click: () => toggleCourseStop(poi.id) }
          })));
    }));
  }

  // ---------- 모드 활성화 / 비활성화 ----------
  function setActive(on) {
    const next = !!on;
    if (next === active) return;
    active = next;
    syncToggleUI();
    if (!hostEnv) return;
    const { root, ctl, syncDemo } = hostEnv;
    if (active) {
      root.setAttribute('data-mode', 'real');
      if (panelEl) panelEl.hidden = false;
      if (captionEl) captionEl.hidden = false;
      if (ctl && ctl.setReal) {
        ctl.setReal({
          center(x, y) {
            state.cx = Math.round(x);
            state.cy = Math.round(y);
            state.stationName = stationAt(state.cx, state.cy);
            rebuildCourse();
            renderPanel();
            syncMap(false);
          },
          radius(m) {
            state.radius = Math.max(100, Math.min(800, Math.round(m / 50) * 50));
            renderPanel();
            syncMap(false);
          },
          radiusEnd() { syncMap(true); },
          recenter() { syncMap(true); }
        });
      }
      renderPanel();
      syncMap(true);
    } else {
      stopWalker();
      if (uiRefs && uiRefs.simBox) uiRefs.simBox.hidden = true;
      if (A.way && A.way.setCourse) A.way.setCourse(null);
      clearRealPins();
      root.removeAttribute('data-mode');
      if (panelEl) panelEl.hidden = true;
      if (captionEl) captionEl.hidden = true;
      if (ctl && ctl.setReal) ctl.setReal(null);
      if (typeof syncDemo === 'function') syncDemo();
    }
  }

  function mount(env) {
    hostEnv = env;
    if (!env || !env.ui) return;
    const panel = buildPanel();
    if (env.ui.panel) env.ui.panel.appendChild(panel);
    if (env.ui.overlay && !captionEl) {
      captionEl = h('p', { class: 'pill real-caption', hidden: true },
        h('span', { class: 'real-cap-dot', 'aria-hidden': 'true' }),
        h('span', { text: 'OpenStreetMap 실제 성수 매장 · 예약/영업 보증 아님' }));
      env.ui.overlay.appendChild(captionEl);
    }
  }

  A.realMode = {
    STATIONS,
    CATEGORIES,
    CAT_LABEL,
    allPois,
    filterPois,
    autoRecommendCourse,
    externalUrls,
    toggleButton,
    mount,
    setActive,
    isActive: () => active,
    resize: () => { if (active) syncMap(false); }
  };
  if (typeof module !== 'undefined') module.exports = A.realMode;
})(globalThis.Alley = globalThis.Alley || {});
