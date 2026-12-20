// 상태와 지도를 잇는다. 어디를 비추고, 핀에 무엇을 쓸지 여기서 정한다.
// 상태는 바꾸지 않는다. 지도에서 고른 것은 on의 함수로 알린다: onCenter(x, y), onRadius(m), onShop(id), onStray()
(function (A) {
  const P = () => A.place;
  const L = () => A.alley;
  const T = () => A.copy;
  // 이름표 판의 크기(처음 어림값. 실제 너비는 js/map.js가 잰다). 높이 28, 발표장의 큰 화면에서는 1.5배
  const SHOP = { w: 116, h: 28 };
  const LARGE = { w: 174, h: 42 };
  // 휴대폰에서 예약이 다 모인 가게는 그림만 든 24px 핀으로 접는다
  const PIN = { w: 24, h: 24 };
  // 16시에는 '10명이면 열어요'처럼 글이 길다
  const WIDE = 28;
  // 처음 나타날 때: 핀마다 40ms 간격, 하나는 320ms (css/map.css의 pin-rise와 같은 값)
  const RISE = Object.freeze({ step: 40, ms: 320 });

  function h(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  }
  const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const attr = (el, k, v) => { if (v === null) el.removeAttribute(k); else if (el.getAttribute(k) !== v) el.setAttribute(k, v); };

  // 손님 화면의 A.search와 맞춘 것: A.search.matches()가 null이면 아무것도 바꾸지 않는다.
  // 배열이면 맞는 가게의 id가 순서대로 들어 있고, 나머지 가게의 이름표와 핀은 흐려진다(누를 수는 있다). 건물과 불빛은 그대로다
  function found(S) {
    try {
      const s = S === undefined ? A.search : S;
      const m = s && typeof s.matches === 'function' ? s.matches() : null;
      return Array.isArray(m) ? m.map(String) : null;
    } catch (e) { return null; }
  }
  // 가게 하나가 어떻게 보이는지: '' (A.search가 null), 'match', 'dim'
  const dimOf = (id, list) => (!list ? '' : list.indexOf(String(id)) >= 0 ? 'match' : 'dim');

  function mount(host, on) {
    let state = null;
    let view = null;
    let touched = false;      // 지도를 손으로 옮겼다. 다시 맞추지 않는다
    let fitted = null;        // 마지막으로 맞춘 화면과 범위 { kind, cx, cy, r }
    let playing = null;       // 확인 장면: { out: {id: reason}, open: [id] }
    let spotsKey = '';
    let spots = {};
    let search = null;        // A.search에 맞는 가게 id (null이면 아무것도 바꾸지 않는다)
    let realCb = null;
    const pins = new Map();
    const map = A.map.mount(host, {
      center(x, y) { if (realCb && realCb.center) realCb.center(x, y); else on.onCenter(x, y); },
      // up: 지도가 저절로 작아지는 동안에는 단위의 위쪽으로 맞춘다(js/map.js follow)
      radius(m, up) { if (realCb && realCb.radius) realCb.radius(m, up); else on.onRadius(m, up); },
      radiusEnd() { if (realCb && realCb.radiusEnd) realCb.radiusEnd(); else if (state) frame('edit', 320); },
      // 이름표와 배지의 자리가 정해질 때마다 광고 칩을 다시 잰다(자리가 늦게 정해져도 칩이 배지와 겹치지 않게)
      laid() { if (!realCb && state) chips(); },
      moved() { if (realCb && realCb.moved) realCb.moved(); else if (!touched) { touched = true; on.onStray(); } }
    });
    host.tabIndex = 0;
    host.setAttribute('role', 'group');
    const centre = h('span', 'map-centre');
    // 범위의 가운데가 역이면 가운데 표시가 그 역의 노선 배지가 된다(길의 점선은 그대로 여기서 시작한다)
    const badge = h('span', 'st-badge');
    badge.setAttribute('aria-hidden', 'true');
    centre.append(h('span', 'map-centre-dot'), badge);
    function stationAt(x, y) {
      const st = P().stations ? P().stations(mapData()).find((s) => s.x === x && s.y === y) : null;
      return st && A.map.lineOf ? A.map.lineOf(st.name) : null;
    }
    function centreLook(x, y) {
      const line = stationAt(x, y);
      centre.classList.toggle('is-station', !!line);
      if (!line) return;
      badge.style.setProperty('--line', line.colour);
      text(badge, line.mark);
      badge.classList.toggle('is-ring', !line.mark);
    }

    const small = () => window.innerWidth < 600;
    const large = () => window.innerWidth >= 1700 && window.innerHeight >= 880;
    // 휴대폰의 보고서에서는 지도가 낮은 띠라서 땅 점만 둔다
    function sizeOf(info, phase) {
      if (small() && info.pin) return { icon: false, w: PIN.w + 6, h: PIN.h + 6 };
      const base = large() ? LARGE : SHOP;
      const bump = small() ? 4 : large() ? 10 : 8;
      return { w: base.w + bump + (phase === 'condition' ? WIDE * (large() ? 1.5 : 1) : 0), h: base.h + bump, icon: small() && phase === 'report' };
    }
    // 이름표가 피할 것: 지도 단추와 왼쪽 위의 알약
    function controls() {
      const box = host.getBoundingClientRect();
      const stage = host.parentNode;
      return [...stage.querySelectorAll('.map-tools > button, .caption, .map-credit')].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0)
        .map((r) => ({ x0: Math.round(r.left - box.left), y0: Math.round(r.top - box.top), x1: Math.round(r.right - box.left), y1: Math.round(r.bottom - box.top) }));
    }
    const mapData = () => (A.maps || {}).seongsu || null;

    // ---------- 핀 ----------
    function shopPin(shop, info, phase) {
      const id = 'shop:' + shop.id;
      let p = pins.get(id);
      if (!p) {
        // 판(그림, 이름, 수) 하나와, 판에서 가게 문 앞의 땅 점까지 내려가는 기둥
        const el = h('button', 'pin pin-shop');
        el.type = 'button';
        el.dataset.id = shop.id;
        const glyph = h('span', 'pin-glyph');
        glyph.append(A.dom.icon(shop.trade, shop.id));
        const name = h('span', 'pin-name');
        const num = h('span', 'pin-num num');
        el.append(glyph, name, num, h('span', 'pin-post'), h('span', 'pin-foot'));
        // 예시 광고의 가게(js/ad.js): 지도에서도 배지가 조금 크고, 옆에 목록과 같은 '광고 · 예시' 칩. 판의 크기는 그대로다
        let chip = null;
        if (A.ad && A.ad.isAd(shop.id)) {
          el.classList.add('is-ad');
          chip = h('span', 'pin-ad', T().ad.chip);
          chip.setAttribute('aria-hidden', 'true');
          // 같은 가게 그림을 재사용하고 업종이 바뀌면 아래에서 함께 갱신한다.
          chip.prepend(glyph.firstElementChild.cloneNode(true));
          chip.hidden = true;
          el.append(chip);
        }
        el.addEventListener('click', () => { if (p.tap) on.onShop(shop.id); });
        p = { el, glyph, name, trade: shop.trade, num, tap: false, chip };
        pins.set(id, p);
      }
      p.tap = info.tap;
      text(p.name, info.top);
      // 내 가게의 업종은 조건 화면에서 바뀐다
      if (p.trade !== shop.trade) {
        p.trade = shop.trade;
        p.glyph.replaceChildren(A.dom.icon(shop.trade, shop.id));
        if (p.chip) p.chip.firstElementChild.replaceWith(p.glyph.firstElementChild.cloneNode(true));
      }
      text(p.num, info.num);
      // 손님 신청이 모일 때와 20시 30분 결정을 구분한다. 광고는 신청 수에 영향을 주지 않는다.
      if (A.fx && A.fx.setState) {
        const share = info.share || 0;
        const mood = info.open ? 'on' : phase === 'pledge' && share >= .5 ? 'warm' : 'off';
        A.fx.setState(p.glyph.firstElementChild, mood, undefined, share);
        if (p.chip) A.fx.setState(p.chip.firstElementChild, mood, undefined, share);
      }
      const look = dimOf(shop.id, search);
      // 찾은 가게는 휴대폰에서도 그림 핀으로 접지 않고 이름표를 지킨다
      if (look === 'match') info.pin = false;
      ['full', 'open', 'out', 'own', 'mine', 'quiet', 'on', 'tiny', 'key', 'pin'].forEach((c) => p.el.classList.toggle('is-' + c, !!info[c]));
      p.el.classList.toggle('is-dim', look === 'dim');
      p.el.classList.toggle('is-match', look === 'match');
      // 맞는 가게의 이름표가 먼저 자리를 얻는다(A.search의 순서대로)
      if (look === 'match') info.rank = Math.min(info.rank, -40 + search.indexOf(String(shop.id)));
      else if (look === 'dim') info.rank += 60;
      // 누를 수 없는 동안에는 단추가 아니라 그림이다
      attr(p.el, 'role', info.tap ? null : 'img');
      attr(p.el, 'tabindex', info.tap ? null : '-1');
      attr(p.el, 'aria-label', p.chip && phase === 'pledge' ? info.label + ', ' + T().ad.chip : info.label);
      attr(p.el, 'aria-hidden', info.tiny ? 'true' : null);
      const at = spots[shop.id];
      // 휴대폰에서는 내 예약과 아직 예약이 모자란 가게가 판을 지킨다
      const keepPlate = info.open || info.mine || info.own || look === 'match' || (look !== 'dim' && (info.seen || (small() && phase === 'pledge' && !info.full)));
      map.pin(id, p.el, at.pinX ?? at.x, at.pinY ?? at.y, info.tiny ? {} : Object.assign({ rank: info.rank, must: !!keepPlate }, sizeOf(info, phase)));
    }
    // 가게 순서와 지도 위치를 바꾸지 않고 광고 칩만 빈 공간에 놓는다.
    // 화면이 좁아지면 점 옆에 작은 상품 그림도 붙인다. 빈자리가 없으면 목록에서 확인한다.
    let chipFrame = 0;
    function chips() {
      if (chipFrame || typeof requestAnimationFrame !== 'function') return;
      chipFrame = requestAnimationFrame(() => requestAnimationFrame(() => {
        chipFrame = 0;
        const box = host.getBoundingClientRect();
        pins.forEach((p) => {
          const tag = p.chip;
          if (!tag) return;
          const cls = p.el.classList;
          const eligible = state && state.phase === 'pledge' && !p.el.hidden && p.el.offsetWidth &&
            !['is-tiny','is-dim','is-flying','is-quiet'].some(key => cls.contains(key));
          if (!eligible) { tag.hidden = true; return; }
          const needle = cls.contains('is-dot')
            ? (cls.contains('is-bare') ? p.el.querySelector('.pin-foot') : p.glyph)
            : p.el;
          const base = p.el.getBoundingClientRect(), at = needle.getBoundingClientRect();
          const nodes = host.parentNode.querySelectorAll('.pin-shop:not(.is-dot), .pin-foot, .pin-shop.is-dot .pin-glyph, .map-tools > button, .caption, .map-credit, .map-ring-plate, .map-centre-dot, .st-badge');
          const obstacles = [...nodes].filter(o => o !== needle && o !== p.el)
            .map(o => o.getBoundingClientRect()).filter(q => q.width > 0 && q.height > 0);
          tag.hidden = false;
          const w = tag.offsetWidth, h = tag.offsetHeight;
          const x = (at.left + at.right - w) / 2, y = (at.top + at.bottom - h) / 2;
          const candidates = [[at.right + 6,y],[at.left - w - 6,y],[x,at.top - h - 5],[x,at.bottom + 7]];
          const spot = candidates.find(([l,t]) =>
            l >= box.left + 4 && t >= box.top + 4 && l + w <= box.right - 4 && t + h <= box.bottom - 4 &&
            !obstacles.some(q => q.left < l+w+3 && q.right > l-3 && q.top < t+h+3 && q.bottom > t-3));
          if (!spot) { tag.hidden = true; return; }
          const left = Math.round(spot[0] - base.left - p.el.clientLeft);
          const top = Math.round(spot[1] - base.top - p.el.clientTop);
          tag.style.transform = 'translate(' + left + 'px,' + top + 'px)';
        });
      }));
    }
    // 지도가 처음 보일 때 한 번만: 핀이 40ms씩 차례로 6px 올라오며 나타난다(css/map.css의 is-rise). 다시 그릴 때는 하지 않는다
    let risen = false;
    function rise(ids, reduced) {
      if (risen || !ids.length) return;
      risen = true;
      if (reduced) return;
      const els = ids.map((id) => pins.get(id)).filter(Boolean).map((p) => p.el);
      els.forEach((el, i) => { el.style.setProperty('--rise', String(i)); el.classList.add('is-rise'); });
      if (typeof setTimeout === 'function') setTimeout(() => els.forEach((el) => el.classList.remove('is-rise')), RISE.step * els.length + RISE.ms + 80);
    }
    function keep(ids) {
      map.ids.forEach((id) => { if (ids.indexOf(id) < 0) map.unpin(id); });
    }

    // 가게가 설 자리. 같은 범위이면 그대로 둔다
    function place() {
      const data = mapData();
      const key = JSON.stringify(state.place) + !!data;
      if (key === spotsKey) return;
      spotsKey = key;
      spots = A.city.storefronts(P().shops(state.place), state.place, data);
    }

    // 핀 하나에 쓸 것
    function infoOf(shop, i) {
      const phase = state.phase;
      const S = T().scene;
      const own = !!shop.mine && view.owns;
      const name = L().label(shop);
      const out = { tap: false, top: own ? S.mine : name, num: '', part: null, rank: i + 2, own };
      if (view.waiting) return Object.assign(out, { tiny: true, label: S.virtual(name) });
      if (phase === 'condition') {
        return Object.assign(out, { quiet: !own, num: own ? T().condition.pledgesValue(shop.m) : T().shop.needs(shop.m), rank: own ? 0 : i + 2,
          label: S.plain(S.virtual(name), '') });
      }
      const counts = view.counts || L().counts(state);
      const n = counts[shop.id];
      out.share = shop.m ? Math.min(1, n / shop.m) : 0;
      const j = playing || (state.result ? { open: state.result.open, out: state.result.off } : null);
      const mine = state.pledges[view.visitor] === shop.id;
      const card = view.card === shop.id;
      // 다 모인 가게는 '10명'처럼 수만 쓴다(이름표에는 체크 글자를 두지 않는다)
      Object.assign(out, { full: n >= shop.m, part: Math.min(1, n / shop.m), num: T().guest.count(n, shop.m).replace(/\s*\u2713$/, ''), mine, on: card,
        rank: card ? 0 : own || mine ? 1 : i + 2, tap: phase === 'pledge', seen: phase === 'pledge' && i === 0 });
      out.pin = small() && phase === 'pledge' && out.full && !mine && !own && !card;
      let said = '';
      if (j && phase !== 'pledge') {
        const off = j.out[shop.id];
        if (j.open.indexOf(shop.id) >= 0) Object.assign(out, { open: true, num: S.open, part: null, rank: out.rank - 20 });
        else if (off) Object.assign(out, { out: true, num: off.reason === 'shops' ? S.short : S.miss(off.need - off.have), part: null });
        // 꺼진 밤에는 조금 모자랐던 가게를 먼저 보인다
        if (off && !j.open.length && off.reason !== 'shops') out.rank = off.need - off.have - 20;
        said = out.num;
        // 다른 가게에 예약했다면: 옮긴 내 예약과, 그래서 모자라진 가게를 함께 짚는다
        if (view.other && mine) out.num = S.moved;
        if (view.other && view.other.from === shop.id) Object.assign(out, { seen: true, key: !!off, rank: -30 });
        if (state.visit && state.visit.id === shop.id && state.visit.step === 'here') out.num = S.here;
      }
      out.label = S.shop((own ? S.mine + ' ' : '') + S.virtual(name), n, shop.m, said);
      return out;
    }

    // ---------- 비추는 곳 ----------
    const START_R = 320;   // 범위가 아직 없는 휴대폰에 보이는 거리(m)
    function frame(kind, ms) {
      const p = state.place;
      const b = P().bounds(mapData());
      const around = (r) => ({ x0: p.cx - r, y0: p.cy - r, x1: p.cx + r, y1: p.cy + r });
      map.limit(0.25, 8, !b ? null : { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 });
      if (kind === 'start') { map.fit(around(START_R), ms, 0); return; }
      if (kind === 'edit' || kind === 'real') { map.fit(around(p.r), ms, 18); return; }
      // 가게가 모두 보이게. 넓은 범위를 작은 화면에서 볼 때는 너무 작아지지 않게 가까운 곳부터 보인다
      const box = (entries) => { const list = entries.map(a=>({x:a.pinX ?? a.x,y:a.pinY ?? a.y}));return ({ x0: Math.min(...list.map((q) => q.x)), y0: Math.min(...list.map((q) => q.y)), x1: Math.max(...list.map((q) => q.x)), y1: Math.max(...list.map((q) => q.y)) }); };
      const all = box(state.shops.map((s) => spots[s.id]).concat([{ x: p.cx, y: p.cy }]));
      const wide = Math.max(all.x1 - all.x0, all.y1 - all.y0) > 420 && host.clientWidth < 600;
      // 낮은 휴대폰의 결과에서는 문 연 가게끼리 맞춰 이름표가 서로 덮지 않게 한다
      const open = state.phase === 'result' && state.result && host.clientWidth < 600 && window.innerHeight < 700 ? state.result.open : [];
      const list = open.length ? open : wide ? state.shops.slice(0, 8).map((s) => s.id) : null;
      const low = host.clientWidth < 600 && window.innerHeight < 700;
      map.fit(list ? box(list.map((id) => spots[id])) : all, ms, open.length ? 44 : low ? 49 : 58);
    }

    function sync(s, v) {
      state = s;
      view = v;
      if (realCb) return;
      search = found();
      map.reduce(!!v.reduced);
      map.light(s.phase);
      attr(host, 'aria-label', T().scene.map);
      const padded = map.inset(v.inset || {});
      const p = s.place;
      const kind = v.unknown ? 'start' : v.canPlace ? 'edit' : s.phase === 'report' && !s.result ? 'real' : 'shops';
      map.show(mapData());
      place();
      // 넓은 화면에서는 원 위의 작은 판에 범위와 걷는 시간을 쓴다(휴대폰에서는 범위 단추에 있다)
      const label = !small() && ['intro', 'condition', 'pledge'].indexOf(s.phase) >= 0 ? T().place.radius(p.r) + ' · ' + T().place.walk(P().minutes(p.r)) : '';
      // max: 가장 큰 범위(m). 가장자리를 화면 밖으로 당겨 지도가 저절로 작아질 때 이 범위가 화면에 들어오는 데서 멈춘다
      map.ring(kind === 'start' ? null : { x: p.cx, y: p.cy, r: p.r, edit: kind === 'edit', label, max: P().maxRadius(P().bounds(mapData())) });
      centreLook(p.cx, p.cy);
      map.here(kind === 'edit' || kind === 'shops' ? centre : null);
      const ids = [];
      if (kind === 'edit' || kind === 'shops') {
        s.shops.forEach((shop, i) => { shopPin(shop, infoOf(shop, i), s.phase); ids.push('shop:' + shop.id); });
      }
      keep(ids);
      chips();
      rise(ids, !!v.reduced);
      // 손으로 옮긴 뒤에도 지도 단추와 알약은 피한다(이름표는 손을 뗀 뒤에만 자리를 바꾼다)
      map.avoid(controls());
      map.links(playing ? s.shops.map((shop) => ({ id: shop.id, x: spots[shop.id].pinX ?? spots[shop.id].x, y: spots[shop.id].pinY ?? spots[shop.id].y, on: !playing.out[shop.id] && !playing.done })) : []);
      const j = playing || s.result;
      map.glow(j && s.phase !== 'pledge' ? j.open.map((id) => spots[id]) : []);
      if (A.way && A.way.onMap) A.way.onMap(map, s, v, kind === 'edit' || kind === 'shops');
      // 화면이나 범위가 바뀌면 다시 맞추고, 같은 화면에서는 사람이 움직인 대로 둔다
      const next = { kind, cx: p.cx, cy: p.cy, r: p.r, w: host.clientWidth, h: host.clientHeight };
      // 큰 QR이 지도를 덮어 크기가 0인 동안에는 맞추지 않는다. 다시 보이면 새로 맞춘다
      if (!host.clientWidth || !host.clientHeight) { fitted = null; return; }
      const was = fitted;
      fitted = next;
      if (map.edging) return;
      if (!was || was.kind !== kind || was.r !== p.r) { touched = false; frame(kind, was ? 420 : 0); }
      else if (was.cx !== p.cx || was.cy !== p.cy) {
        // 같은 크기의 범위를 옮긴 것뿐이면 크기는 두고 칸에만 맞춘다
        if (kind === 'edit') map.moveTo({ x: p.cx, y: p.cy, s: map.cam.s }, 160);
        else { touched = false; frame(kind, 420); }
      } else if ((padded || was.w !== next.w || was.h !== next.h) && !touched) frame(kind, 260);
    }

    // ---------- 20시 30분 확인 장면 ----------
    function playJudge(j, o) {
      const wait = (ms) => new Promise((done) => {
        if (o.signal.aborted) { done(); return; }
        const t = window.setTimeout(done, ms);
        o.signal.addEventListener('abort', () => { window.clearTimeout(t); done(); }, { once: true });
      });
      const draw = () => sync(state, view);
      const run = async () => {
        playing = { out: {}, open: [] };
        draw();
        if (o.reduced) { o.onOpen(); return; }
        await wait(450);
        for (let i = 0; i < j.rounds.length && !o.signal.aborted; i += 1) {
          j.rounds[i].failed.forEach((f) => { playing.out[f.id] = f; });
          draw();
          o.onRound(i);
          // 모두 남은 차례에는 기다리지 않고 바로 불을 켠다
          await wait(j.rounds[i].failed.length ? 900 : 380);
        }
        // 불이 먼저 켜지고, 다 켜진 뒤에 결과의 글이 나온다
        for (let i = 0; i < j.open.length && !o.signal.aborted; i += 1) {
          playing.open = j.open.slice(0, i + 1);
          draw();
          // 가게 불은 80ms씩 차례로 켜진다(한 곳은 300ms 동안)
          await wait(80);
        }
        if (j.open.length) await wait(520);
        playing.done = true;
        o.onOpen();
      };
      return run().then(() => { playing = null; }, () => { playing = null; });
    }

    return {
      sync, playJudge,
      rawMap: map,
      setReal(cb) {
        realCb = cb || null;
        keep([]);
        if (!realCb) {
          fitted = null;
          touched = false;
        }
      },
      stop() { playing = null; },
      zoom(k) { touched = true; map.zoom(k); },
      recenter() {
        if (realCb && realCb.recenter) { realCb.recenter(); return; }
        if (!state || !fitted) return;
        touched = false;
        frame(fitted.kind, 320);
      }
    };
  }

  A.mapview = { mount, found, dimOf, RISE };
  if (typeof module !== 'undefined') module.exports = A.mapview;
})(globalThis.Alley = globalThis.Alley || {});
