// 가게까지 가는 길 (FACTS_ADD A19). 손님이 시작한 자리(내 위치, 아니면 고른 역이나 자리)에서 가게마다
// 방향(화살표와 북, 북동 ...), 거리(m), 걷는 시간을 보이고, 고른 가게까지 지도에 선을 긋는다.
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

  // 가게 하나: { from, word, degrees, metres, minutes, kind }
  function infoFor(st, shopId) {
    const s = startOf(st);
    const to = spotsOf(st)[shopId];
    if (!s || !to) return null;
    const degrees = bearing(s, to);
    const m = metres(s, to);
    return { from: s.from, name: s.name, word: word(degrees), degrees, metres: m, minutes: minutes(m), kind: 'straight', x0: s.x, y0: s.y, x1: to.pinX ?? to.x, y1: to.pinY ?? to.y };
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

  // 목록 위의 한 줄 (한 번만): 성수역에서 잰 직선 거리예요. 목록이 숨으면 함께 숨는다
  let leadEl = null;
  function lead(list, st, view) {
    cur = { st, view };
    if (!list || !list.parentNode || !C() || typeof document === 'undefined') return;
    if (!leadEl) { leadEl = document.createElement('p'); leadEl.className = 'way-lead fine'; }
    const s = startOf(st);
    set(leadEl, s ? C().lead(fromText(s)) : '');
    if (leadEl.nextSibling !== list || leadEl.parentNode !== list.parentNode) list.parentNode.insertBefore(leadEl, list);
    leadEl.hidden = !!list.hidden || !s;
  }
  // 목록이 숨거나 보인 뒤에 앞말도 맞춘다
  function leadShow(list) { if (leadEl && list) leadEl.hidden = !!list.hidden || !leadEl.textContent; }

  // 가게 카드의 한 줄: [화살표] 성수역에서 북동쪽 120m · 걸어서 약 2분 (+ 나침반 단추)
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
    const el = document.createElement('div');
    el.className = 'way-card';
    el.hidden = true;
    const words = document.createElement('div');
    words.className = 'way-card-words';
    words.append(text, note);
    el.append(svg, words, btn);
    let last = null;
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
        // 카드는 휴대폰에서 목록의 앞말(직선 거리예요)을 가리므로 거리가 직선이라는 것을 카드 안에서 말한다 (FACTS_ADD A19)
        set(text, fromText(startOf(st)) + ' ' + C().dir(i.word) + ' ' + C().straight(i.metres) + ' · ' + C().walk(i.minutes).replace(/ /g, '\u00a0'));
        btn.hidden = !Compass.maybe();
        draw();
      }
    };
  }

  // ---------- 나침반 ----------
  // 휴대폰이 방향을 알려 줄 때만 쓴다. 아이폰은 누른 뒤에 허락을 받아야 한다
  const Compass = {
    heading: null,
    on: false,
    fns: [],
    handler: null,
    seen: false,            // 이 기기가 북쪽을 기준으로 한 방향을 한 번이라도 알려 왔다
    listen(fn) { this.fns.push(fn); },
    // 단추를 보일지: 아이폰처럼 눌러서 허락을 받아야 하는 기기이거나, 방향을 이미 알려 온 기기일 때만.
    // 방향을 모르는 기기(컴퓨터, 방향 센서가 없는 휴대폰)에서는 단추가 없고 화살표는 지도 기준이다
    maybe() {
      if (typeof window === 'undefined') return false;
      const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const D = window.DeviceOrientationEvent;
      return touch && ((!!D && typeof D.requestPermission === 'function') || this.seen);
    },
    // 허락이 필요 없는 기기에서 방향이 오는지 조용히 한 번 본다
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

  // ---------- 지도 ----------
  // 카드를 연 가게, 아니면 내가 예약한 가게까지 선 하나. js/mapview.js가 sync마다 부른다. shown: 가게 핀이 지도에 있다
  function onMap(map, st, view, shown) {
    if (!map || typeof map.way !== 'function') return;
    let id = null;
    if (shown && view && st && st.role === 'guest') id = view.card || (st.pledges ? st.pledges[view.visitor] : null) || null;
    const i = id && C() ? infoFor(st, id) : null;
    map.way(i ? { x0: i.x0, y0: i.y0, x1: i.x1, y1: i.y1, label: C().straight(i.metres), kind: i.kind } : null);
  }
  // js/map.js가 그릴 때마다 부른다: 이름표(핀) 밑의 캔버스에 2px 점선과 가운데의 작은 판.
  // 선은 밝은 지도에서 먹색, 밤의 지도(20시 30분 결과)에서는 밤 위의 글자색이다 (css/tokens.css)
  const tones = {};
  function tone(name, alt) {
    if (!tones[name] && typeof getComputedStyle === 'function') tones[name] = (getComputedStyle(document.documentElement).getPropertyValue(name) || '').trim();
    return tones[name] || alt;
  }
  function paint(ctx, toPx, dpr, r, night) {
    if (!r) return;
    const ink = tone('--ink', '#1D1D1F');
    const line = night ? tone('--on-night', '#F3F2EE') : ink;
    const [ax, ay] = toPx(r.x0, r.y0);
    const [bx, by] = toPx(r.x1, r.y1);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = line;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.setLineDash(r.kind === 'street' ? [] : [5, 5]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
    // 시작점: 작은 흰 원
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ax, ay, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 가운데의 작은 판
    // 발표장의 큰 화면(css/map.css의 1700x880 미디어)에서는 이름표처럼 1.5배
    const k = typeof window !== 'undefined' && window.innerWidth >= 1700 && window.innerHeight >= 880 ? 1.5 : 1;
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
    ctx.restore();
  }

  // 내 위치를 받았을 때 js/main.js가 부른다 (100m 칸에 맞춘 자리 또는 null). 정확한 값은 오지 않는다
  function setMe(at) { me = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: at.x, y: at.y } : null; }

  A.way = { bearing, eighth, word, metres, minutes, info, infoFor, startOf, fromText, row, lead, leadShow, cardLine, onMap, paint, me: setMe, Compass };
  if (typeof module !== 'undefined') module.exports = A.way;
})(globalThis.Alley = globalThis.Alley || {});
