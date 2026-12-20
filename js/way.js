// 가게까지 가는 길 (FACTS_ADD A19 + 성수동 실제 도로 기반 도보 네비게이션).
// 손님이 시작한 자리(내 위치, 아니면 고른 역이나 자리)에서 가게마다 방향, 실제 골목길 거리(m),
// 걷는 시간, 턴바이턴 단계별 안내를 보이고, 고른 가게까지 실제 도로 경로선·도보 아바타·야간 점등 코스를 지도에 그린다.
// 지도는 북쪽이 위다(평면과 3D 모두 돌리지 않는다). 좌표는 js/place.js와 같다: x는 동쪽, y는 남쪽이 +, 단위 m
(function (A) {
  'use strict';
  const C = () => A.copy && A.copy.way;
  const WALK = 67;          // 1분에 걷는 m. js/place.js, js/alley.js와 같다
  const ME_NEAR = 120;      // 내 위치(100m 칸)를 받은 자리에서 이만큼 안이면 '내 위치에서'로 본다

  // ---------- 계산 (화면과 상관없는 함수) ----------
  // a에서 b를 보는 방향. 북쪽 0도, 시계 방향
  function bearing(a, b) {
    const d = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
    const n = Math.round(((d % 360) + 360) % 360);
    return n === 360 ? 0 : n;
  }
  // 여덟 방향의 번호 (0 북, 1 북동, ... 7 북서)
  const eighth = (deg) => Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  const word = (deg) => (C() ? C().words[eighth(deg)] : ['북', '북동', '동', '남동', '남', '남서', '서', '북서'][eighth(deg)]);
  // 곧은 거리를 5m 단위로, 적어도 5m
  const metres = (a, b) => Math.max(5, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 5) * 5);
  // 걷는 시간: 1분에 67m, 적어도 1분 (js/alley.js의 walk와 같은 규칙)
  const minutes = (m) => Math.max(1, Math.round(m / WALK));

  // ---------- 지금 화면의 상태 ----------
  let cur = null;           // { st, view }
  let me = null;            // 내 위치로 받은 자리(100m 칸) {x, y}
  let spotsKey = '';
  let spots = {};
  let routeCacheKey = '';
  const routeCache = new Map();

  // 지도 위 추가 오버레이 상태 (도보 시뮬레이션 아바타 & 20:30 야간 점등 코스)
  let activeMap = null;
  let walkerOverlay = null; // { x, y, deg, progress, points, shopId }
  let courseOverlay = null; // A.nav.planCourse(...) 결과 객체

  const mapData = () => (A.maps && A.maps.seongsu) || null;
  function spotsOf(st) {
    const P = A.place;
    if (!P || !st || !st.place) return {};
    const data = mapData();
    const key = JSON.stringify(st.place) + !!data;
    if (key !== spotsKey) {
      spotsKey = key;
      // js/mapview.js와 같은 함수와 같은 값: 지도의 핀과 같은 자리다
      spots = A.city ? A.city.storefronts(P.shops(st.place), st.place, data) : P.put(P.shops(st.place), st.place, data ? data.roads : []);
      routeCache.clear();
      routeCacheKey = key;
    }
    return spots;
  }
  // 어디에서 시작했는지: { from: 'me' | 'start', name: 역 이름 또는 '', x, y }
  function startOf(st) {
    const p = st && st.place;
    if (!p) return null;
    const at = { x: p.cx, y: p.cy };
    if (me && Math.hypot(me.x - at.x, me.y - at.y) <= ME_NEAR) return Object.assign({ from: 'me', name: '' }, at);
    const st0 = A.place && A.place.stations ? A.place.stations(mapData()).find((s) => s.x === at.x && s.y === at.y) : null;
    const name = st0 ? st0.name : (at.x === 0 && at.y === 0 ? '성수역' : '');
    return Object.assign({ from: 'start', name }, at);
  }
  // 목록이나 카드에서 쓰는 앞말: 내 위치에서 / 성수역에서 / 고른 자리에서
  function fromText(s) {
    const c = C();
    if (!s || !c) return '';
    return s.from === 'me' ? c.me : s.name ? c.from(s.name) : c.spot;
  }
  function startLabel(s) {
    if (!s) return '출발지';
    return s.from === 'me' ? '내 위치' : s.name || '고른 자리';
  }

  // 가게 하나: { from, word, degrees, metres, minutes, kind, points, steps, straightMetres }
  function infoFor(st, shopId) {
    const s = startOf(st);
    const to = spotsOf(st)[shopId];
    if (!s || !to) return null;
    const x1 = to.pinX ?? to.x;
    const y1 = to.pinY ?? to.y;
    const degrees = bearing(s, { x: x1, y: y1 });
    const straightM = metres(s, { x: x1, y: y1 });
    const shopObj = A.alley && typeof A.alley.shopOf === 'function' ? A.alley.shopOf(st, shopId) : null;
    const toName = shopObj && A.alley.label ? A.alley.label(shopObj) : '';
    const data = mapData();

    if (A.nav && typeof A.nav.findPath === 'function' && data && data.roads && data.roads.length) {
      const ck = routeCacheKey + '|' + s.x + ',' + s.y + '|' + shopId + '|' + s.from + '|' + toName;
      let path = routeCache.get(ck);
      if (!path) {
        path = A.nav.findPath({ x: s.x, y: s.y }, { x: x1, y: y1 }, {
          mapData: data,
          fromName: startLabel(s),
          toName
        });
        routeCache.set(ck, path);
      }
      return {
        from: s.from,
        name: s.name,
        word: word(degrees),
        degrees,
        metres: path.metres,
        straightMetres: straightM,
        minutes: path.minutes,
        kind: path.kind,
        points: path.points,
        steps: path.steps,
        x0: s.x,
        y0: s.y,
        x1,
        y1
      };
    }

    return {
      from: s.from,
      name: s.name,
      word: word(degrees),
      degrees,
      metres: straightM,
      straightMetres: straightM,
      minutes: minutes(straightM),
      kind: 'straight',
      points: [{ x: s.x, y: s.y }, { x: x1, y: y1 }],
      steps: [],
      x0: s.x,
      y0: s.y,
      x1,
      y1
    };
  }
  const info = (shopId) => (cur ? infoFor(cur.st, shopId) : null);

  // ---------- 화면 ----------
  const NS = 'http://www.w3.org/2000/svg';
  // 위(북)를 가리키는 작은 화살표. 방향만큼 돌린다
  function arrow() {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('class', 'way-arrow');
    svg.setAttribute('aria-hidden', 'true');
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'way-turn');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M8 2.5 L12.5 13 L8 10.6 L3.5 13 Z');
    g.append(p);
    svg.append(g);
    return svg;
  }
  function turnSvg(kind) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('class', 'way-step-ico is-' + kind);
    svg.setAttribute('aria-hidden', 'true');
    const paths = {
      start: 'M10 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm0 7v5',
      arrive: 'M10 3.5a4.5 4.5 0 0 0-4.5 4.5c0 3.4 4.5 8.5 4.5 8.5s4.5-5.1 4.5-8.5A4.5 4.5 0 0 0 10 3.5zm0 6a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z',
      straight: 'M10 16V4m0 0L6.5 7.5M10 4l3.5 3.5',
      right: 'M6 16V9a2 2 0 0 1 2-2h6.5m0 0L11.5 4m3 3-3 3',
      'slight-right': 'M7 16v-5.5L13.5 4m0 0H9.5m4 0v4',
      left: 'M14 16V9a2 2 0 0 0-2-2H5.5m0 0L8.5 4m-3 3 3 3',
      'slight-left': 'M13 16v-5.5L6.5 4m0 0h4m-4 0v4',
      uturn: 'M13.5 16V8.5a3.5 3.5 0 0 0-7 0V14m0 0L4 11.5M6.5 14 9 11.5'
    };
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', paths[kind] || paths.straight);
    p.setAttribute('fill', kind === 'arrive' ? 'currentColor' : 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '1.8');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.append(p);
    return svg;
  }
  const turn = (svg, deg) => { const g = svg.querySelector('.way-turn'); const v = 'rotate(' + deg + 'deg)'; if (g.style.transform !== v) g.style.transform = v; };
  const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function span(cls, text) { const el = document.createElement('span'); el.className = cls; el.textContent = text; return el; }

  // 목록의 한 줄의 거리 칸: [화살표] 북동쪽 120m · 걸어서 약 2분. 좁으면 방향 말이 먼저 빠진다(css/way.css)
  function row(el, x) {
    const c = C();
    const i = c ? info(x.id) : null;
    if (!i) {
      const g = A.copy && A.copy.guest;
      const t = x.distance === null || !g ? '' : g.distance(x.distance, x.minutes);
      if (el.textContent !== t || el.querySelector('.way-arrow')) el.textContent = t;
      el.__way = null;
      return;
    }
    let parts = el.__way;
    if (!parts || !el.contains(parts.svg)) {
      parts = { svg: arrow(), dir: span('way-word', ''), m: span('way-m num', ''), walk: span('way-walk', '') };
      el.replaceChildren(parts.svg, parts.dir, parts.m, parts.walk);
      el.classList.add('way-dist');
      el.__way = parts;
    }
    turn(parts.svg, i.degrees);
    set(parts.dir, c.dir(i.word) + ' ');
    set(parts.m, c.metres(i.metres));
    set(parts.walk, ' · ' + c.walk(i.minutes));
  }

  // 목록 위의 한 줄 (한 번만): 실제 골목길 도보 거리 안내. 목록이 숨으면 함께 숨는다
  let leadEl = null;
  function lead(list, st, view) {
    cur = { st, view };
    if (!list || !list.parentNode || !C() || typeof document === 'undefined') return;
    if (!leadEl) { leadEl = document.createElement('p'); leadEl.className = 'way-lead fine'; }
    const s = startOf(st);
    const hasStreet = !!(A.nav && mapData() && mapData().roads && mapData().roads.length);
    set(leadEl, s ? (hasStreet ? fromText(s) + ' 실제 성수 골목길을 따라 잰 도보 거리예요.' : C().lead(fromText(s))) : '');
    if (leadEl.nextSibling !== list || leadEl.parentNode !== list.parentNode) list.parentNode.insertBefore(leadEl, list);
    leadEl.hidden = !!list.hidden || !s;
  }
  // 목록이 숨거나 보인 뒤에 앞말도 맞춘다
  function leadShow(list) { if (leadEl && list) leadEl.hidden = !!list.hidden || !leadEl.textContent; }

  // 가게 카드의 한 줄 + 접었다 펴는 실제 도로 턴바이턴 길안내
  function cardLine() {
    const svg = arrow();
    const text = span('way-card-text', '');
    const note = span('way-card-note', '');
    note.hidden = true;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'way-compass';
    btn.dataset.k = 'way-compass';
    btn.hidden = true;
    btn.append(arrow());

    const head = document.createElement('div');
    head.className = 'way-card-head';
    const words = document.createElement('div');
    words.className = 'way-card-words';
    words.append(text, note);
    head.append(svg, words, btn);

    // 실제 골목길 턴바이턴 상세 경로 펼침 UI
    const fold = document.createElement('details');
    fold.className = 'way-steps-fold';
    fold.hidden = true;
    const summary = document.createElement('summary');
    summary.className = 'way-steps-sum';
    summary.textContent = '골목길 상세 경로 보기';
    const stepsList = document.createElement('ol');
    stepsList.className = 'way-steps-list';
    fold.append(summary, stepsList);

    const el = document.createElement('div');
    el.className = 'way-card';
    el.hidden = true;
    el.append(head, fold);

    let last = null;
    let lastStepsKey = '';
    const draw = () => {
      if (!last) return;
      const h = Compass.heading;
      const deg = h === null ? last.degrees : (((last.degrees - h) % 360) + 360) % 360;
      turn(svg, deg);
      set(note, h === null ? '' : C().phone);
      btn.classList.toggle('is-on', h !== null);
      btn.setAttribute('aria-pressed', h !== null ? 'true' : 'false');
      note.hidden = h === null;
      btn.hidden = !Compass.maybe();
    };
    btn.addEventListener('click', () => { Compass.start(draw); });
    Compass.listen(draw);
    return {
      el,
      set(id, st, view) {
        if (st) cur = { st, view };
        const i = C() && st && st.role === 'guest' ? infoFor(st, id) : null;
        el.hidden = !i;
        last = i;
        if (!i) return;
        btn.setAttribute('aria-label', C().compass);
        const distLabel = i.kind === 'street' ? C().street(i.metres) : C().straight(i.metres);
        set(text, fromText(startOf(st)) + ' ' + C().dir(i.word) + ' ' + distLabel + ' · ' + C().walk(i.minutes).replace(/ /g, '\u00a0'));
        const hasSteps = i.kind === 'street' && Array.isArray(i.steps) && i.steps.length >= 2;
        fold.hidden = !hasSteps;
        if (hasSteps) {
          const sk = id + '|' + i.metres + '|' + i.steps.length;
          if (sk !== lastStepsKey) {
            lastStepsKey = sk;
            stepsList.replaceChildren(...i.steps.map((step) => {
              const li = document.createElement('li');
              li.className = 'way-step-item is-' + step.kind;
              const txt = span('way-step-txt', step.text);
              li.append(turnSvg(step.kind), txt);
              return li;
            }));
          }
        }
        btn.hidden = !Compass.maybe();
        draw();
      }
    };
  }

  // ---------- 나침반 ----------
  const Compass = {
    heading: null,
    on: false,
    fns: [],
    handler: null,
    seen: false,
    listen(fn) { this.fns.push(fn); },
    maybe() {
      if (typeof window === 'undefined') return false;
      const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const D = window.DeviceOrientationEvent;
      return touch && ((!!D && typeof D.requestPermission === 'function') || this.seen);
    },
    watch() {
      if (typeof window === 'undefined' || !window.addEventListener) return;
      const look = (e) => {
        if (!(e.absolute && typeof e.alpha === 'number') && typeof e.webkitCompassHeading !== 'number') return;
        this.seen = true;
        window.removeEventListener('deviceorientationabsolute', look);
        this.fns.forEach((f) => f(true));
      };
      window.addEventListener('deviceorientationabsolute', look);
    },
    start(fn) {
      if (this.on) { this.stop(); fn(); return; }
      const go = () => {
        this.on = true;
        this.handler = (e) => {
          let h = null;
          if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;
          else if (e.absolute && typeof e.alpha === 'number') h = (360 - e.alpha) % 360;
          if (h === null) return;
          this.heading = Math.round(h);
          this.fns.forEach((f) => f());
        };
        window.addEventListener('deviceorientationabsolute', this.handler);
        window.addEventListener('deviceorientation', this.handler);
      };
      const D = window.DeviceOrientationEvent;
      if (D && typeof D.requestPermission === 'function') D.requestPermission().then((r) => { if (r === 'granted') go(); }, () => {});
      else go();
    },
    stop() {
      this.on = false;
      this.heading = null;
      if (this.handler) {
        window.removeEventListener('deviceorientationabsolute', this.handler);
        window.removeEventListener('deviceorientation', this.handler);
        this.handler = null;
      }
    }
  };

  Compass.watch();

  // ---------- 지도 오버레이 제어 ----------
  function setWalker(w) {
    walkerOverlay = w || null;
    if (activeMap && typeof activeMap.poke === 'function') activeMap.poke();
  }
  function setCourse(c) {
    courseOverlay = c || null;
    if (activeMap && typeof activeMap.poke === 'function') activeMap.poke();
  }
  function hasOverlay() {
    return !!(walkerOverlay || courseOverlay);
  }

  // 카드를 연 가게, 아니면 내가 예약한 가게까지 선 하나. js/mapview.js가 sync마다 부른다.
  function onMap(map, st, view, shown) {
    activeMap = map || activeMap;
    if (!map || typeof map.way !== 'function') return;
    let id = null;
    if (shown && view && st && st.role === 'guest') id = view.card || (st.pledges ? st.pledges[view.visitor] : null) || null;
    const i = id && C() ? infoFor(st, id) : null;
    if (!i) { map.way(null); return; }
    const label = i.kind === 'street'
      ? C().street(i.metres) + ' · ' + i.minutes + '분'
      : C().straight(i.metres);
    const key = i.kind + '|' + i.x0 + ',' + i.y0 + '|' + i.x1 + ',' + i.y1 + '|' + i.metres;
    map.way({
      key,
      x0: i.x0,
      y0: i.y0,
      x1: i.x1,
      y1: i.y1,
      points: i.points,
      label,
      kind: i.kind
    });
  }

  // ---------- 캔버스 그리기 ----------
  const tones = {};
  function tone(name, alt) {
    if (!tones[name] && typeof getComputedStyle === 'function') tones[name] = (getComputedStyle(document.documentElement).getPropertyValue(name) || '').trim();
    return tones[name] || alt;
  }

  // 픽셀 폴리라인을 따라 일정 간격으로 작은 방향 화살표(쉐브론)를 그린다
  function drawChevrons(ctx, pxPts, color, spacing, size) {
    let carry = spacing * 0.55;
    for (let i = 1; i < pxPts.length; i += 1) {
      const [ax, ay] = pxPts[i - 1];
      const [bx, by] = pxPts[i];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      let d = carry;
      while (d < len - 10) {
        const cx = ax + ux * d;
        const cy = ay + uy * d;
        const ang = Math.atan2(uy, ux);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-size * 0.7, -size * 0.65);
        ctx.lineTo(size * 0.45, 0);
        ctx.lineTo(-size * 0.7, size * 0.65);
        ctx.stroke();
        ctx.restore();
        d += spacing;
      }
      carry = d - len;
    }
  }

  // 픽셀 폴리라인의 절반 지점 좌표 찾기 (거리 배지 위치용)
  function midpointOfPx(pxPts) {
    let total = 0;
    for (let i = 1; i < pxPts.length; i += 1) total += Math.hypot(pxPts[i][0] - pxPts[i - 1][0], pxPts[i][1] - pxPts[i - 1][1]);
    const half = total / 2;
    let acc = 0;
    for (let i = 1; i < pxPts.length; i += 1) {
      const seg = Math.hypot(pxPts[i][0] - pxPts[i - 1][0], pxPts[i][1] - pxPts[i - 1][1]);
      if (acc + seg >= half && seg > 0.5) {
        const t = (half - acc) / seg;
        return {
          x: pxPts[i - 1][0] + (pxPts[i][0] - pxPts[i - 1][0]) * t,
          y: pxPts[i - 1][1] + (pxPts[i][1] - pxPts[i - 1][1]) * t,
          total
        };
      }
      acc += seg;
    }
    return { x: pxPts[0][0], y: pxPts[0][1], total };
  }

  function paintCourse(ctx, toPx, k, night) {
    if (!courseOverlay || !courseOverlay.points || courseOverlay.points.length < 2) return;
    const lamp = tone('--lamp', '#F2A33A');
    const ink = tone('--ink', '#1D1D1F');
    const pxPts = courseOverlay.points.map((p) => toPx(p.x, p.y));

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 부드러운 점등 경로 후광
    ctx.strokeStyle = night ? 'rgba(242, 163, 58, 0.28)' : 'rgba(242, 163, 58, 0.35)';
    ctx.lineWidth = 10 * k;
    ctx.beginPath();
    ctx.moveTo(pxPts[0][0], pxPts[0][1]);
    for (let i = 1; i < pxPts.length; i += 1) ctx.lineTo(pxPts[i][0], pxPts[i][1]);
    ctx.stroke();

    // 메인 앰버 실선
    ctx.strokeStyle = lamp;
    ctx.lineWidth = 4 * k;
    ctx.beginPath();
    ctx.moveTo(pxPts[0][0], pxPts[0][1]);
    for (let i = 1; i < pxPts.length; i += 1) ctx.lineTo(pxPts[i][0], pxPts[i][1]);
    ctx.stroke();

    drawChevrons(ctx, pxPts, night ? '#111317' : '#FFFFFF', 48 * k, 3.2 * k);

    // 코스 순번 배지 (1, 2, 3, 4, 5) — 이름표(위쪽)와 겹치지 않게 아래쪽으로 배치
    courseOverlay.stops.forEach((st) => {
      const [sx, sy] = toPx(st.x, st.y);
      const bx = sx - 13 * k;
      const by = sy + 15 * k;
      const rad = 11 * k;
      ctx.fillStyle = lamp;
      ctx.strokeStyle = night ? '#111317' : '#FFFFFF';
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(bx, by, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.font = '700 ' + (11 * k) + 'px "Alley Sans", "Pretendard Variable", Pretendard, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(st.order), bx, by + 0.5);
    });
    ctx.restore();
  }

  function paintWalker(ctx, toPx, k, night) {
    if (!walkerOverlay) return;
    const lamp = tone('--lamp', '#F2A33A');
    const [wx, wy] = toPx(walkerOverlay.x, walkerOverlay.y);
    const rad = ((walkerOverlay.deg || 0) - 90) * (Math.PI / 180);

    ctx.save();
    // 펄스 후광
    ctx.fillStyle = night ? 'rgba(242, 163, 58, 0.30)' : 'rgba(242, 163, 58, 0.28)';
    ctx.beginPath();
    ctx.arc(wx, wy, 15 * k, 0, Math.PI * 2);
    ctx.fill();

    // 진행 방향 빔
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(rad);
    ctx.fillStyle = night ? 'rgba(242, 163, 58, 0.45)' : 'rgba(29, 29, 31, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 22 * k, -0.45, 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 중앙 보행자 마커
    ctx.fillStyle = lamp;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5 * k;
    ctx.beginPath();
    ctx.arc(wx, wy, 7 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function paint(ctx, toPx, dpr, r, night) {
    if (!r && !courseOverlay && !walkerOverlay) return;
    const ink = tone('--ink', '#1D1D1F');
    const lamp = tone('--lamp', '#F2A33A');
    const line = night ? tone('--on-night', '#F3F2EE') : ink;
    const k = typeof window !== 'undefined' && window.innerWidth >= 1700 && window.innerHeight >= 880 ? 1.5 : 1;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;

    // 1) 야간 점등 코스가 켜져 있으면 코스 경로를 우선 표시
    if (courseOverlay) {
      paintCourse(ctx, toPx, k, night);
    }

    // 2) 단일 가게 경로 표시 (코스가 꺼져 있거나, 도보 시뮬레이션이 진행 중일 때)
    if (r && (!courseOverlay || walkerOverlay)) {
      const pts = r.points && r.points.length >= 2 ? r.points : [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }];
      const pxPts = pts.map((p) => toPx(p.x, p.y));
      const [ax, ay] = pxPts[0];
      const [bx, by] = pxPts[pxPts.length - 1];

      if (r.kind === 'street' && pxPts.length >= 2) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // 외곽 케이싱/발광
        ctx.strokeStyle = night ? 'rgba(242, 163, 58, 0.26)' : 'rgba(255, 255, 255, 0.88)';
        ctx.lineWidth = (night ? 9 : 7) * k;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        for (let i = 1; i < pxPts.length; i += 1) ctx.lineTo(pxPts[i][0], pxPts[i][1]);
        ctx.stroke();

        // 메인 도로 경로 실선
        ctx.strokeStyle = night ? lamp : ink;
        ctx.lineWidth = 4 * k;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        for (let i = 1; i < pxPts.length; i += 1) ctx.lineTo(pxPts[i][0], pxPts[i][1]);
        ctx.stroke();

        // 경로 방향 화살표 쉐브론
        drawChevrons(ctx, pxPts, night ? '#111317' : '#FFFFFF', 44 * k, 3 * k);

        // 시작점 흰 원
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = night ? lamp : ink;
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.arc(ax, ay, 4.5 * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 중간 거리 배지
        const mid = midpointOfPx(pxPts);
        if (r.label && mid.total > 110 * k) {
          ctx.font = '600 ' + 12 * k + 'px "Alley Sans", "Pretendard Variable", Pretendard, system-ui, sans-serif';
          const w = Math.ceil(ctx.measureText(r.label).width) + 16 * k;
          ctx.fillStyle = night ? '#1B1E24' : '#FFFFFF';
          ctx.strokeStyle = night ? 'rgba(242,163,58,0.55)' : 'rgba(0,0,0,.20)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(mid.x - w / 2, mid.y - 11 * k, w, 22 * k, 11 * k);
          else ctx.rect(mid.x - w / 2, mid.y - 11 * k, w, 22 * k);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = night ? '#F3F2EE' : ink;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(r.label, mid.x, mid.y + 0.5);
        }
      } else {
        // 기존 직선 점선 fallback
        ctx.strokeStyle = line;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ax, ay, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (r.label && Math.hypot(bx - ax, by - ay) > 132 * k) {
          ctx.font = '500 ' + 12 * k + 'px "Alley Sans", "Pretendard Variable", Pretendard, system-ui, sans-serif';
          const w = Math.ceil(ctx.measureText(r.label).width) + 14 * k;
          const mx = (ax + bx) / 2;
          const my = (ay + by) / 2;
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = 'rgba(0,0,0,.20)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(mx - w / 2, my - 10 * k, w, 20 * k, 10 * k); else ctx.rect(mx - w / 2, my - 10 * k, w, 20 * k);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = ink;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(r.label, mx, my + 0.5);
        }
      }
    }

    // 3) 도보 시뮬레이션 보행자 마커
    if (walkerOverlay) {
      paintWalker(ctx, toPx, k, night);
    }

    ctx.restore();
  }

  // 내 위치를 받았을 때 js/main.js가 부른다 (100m 칸에 맞춘 자리 또는 null). 정확한 값은 오지 않는다
  function setMe(at) {
    me = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: at.x, y: at.y } : null;
    routeCache.clear();
  }

  A.way = {
    bearing, eighth, word, metres, minutes,
    info, infoFor, startOf, fromText, spotsOf,
    row, lead, leadShow, cardLine, turnSvg,
    onMap, paint, me: setMe, Compass,
    setWalker, setCourse, hasOverlay
  };
  if (typeof module !== 'undefined') module.exports = A.way;
})(globalThis.Alley = globalThis.Alley || {});
