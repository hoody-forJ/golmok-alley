// 상태 저장소와 연결. 상태는 A.alley의 함수로만 바꾸고, 바뀔 때마다 패널(A.ui)과 지도(A.mapview)를 맞춘다.
// 브라우저 뒤로 가기, 새로 고침(sessionStorage), 여러 휴대폰이 함께 쓰는 골목(A.room)도 여기서 묶는다.
(function (A) {
  const KEY = 'night-alley:v1';
  const ARRIVE_MS = 2600;
  const PUBLISH_MS = 400;
  const PLAY_LIMIT_MS = 15000;
  const PENDING_MS = 8000;
  // 이만큼 기다려도 방이 이어지지 않으면 혼자 할 수 있게 한다
  const LATE_MS = 3000;
  // 위치를 이만큼 기다려도 모르면 성수역에서 시작한다
  const LOCATE_MS = 5000;
  // 허락을 묻는 창이 떠 있는 동안은 LOCATE_MS가 흐르지 않는다. 답이 아예 없을 때만 이만큼 기다리고 성수역으로 간다
  const ASK_MS = 30000;
  // 한 방에서 받는 휴대폰 예약의 한도. 넘으면 새 사람의 예약은 받지 않아 방 전체가 멈추지 않는다
  const WISH_MAX = 300;

  let state = null;
  let ctl = null;
  const view = { visitor: '', owner: false, together: false, step: 50, why: '', locating: false, strayed: false, ask: null, other: null, clock: '', play: null, card: null, counts: null, word: '',
    room: { mode: 'solo' } };
  let reduced = false;
  let arrival = null;
  let play = null;
  let host = null;
  let roomCode = null;
  let pubTimer = 0;
  let pubAgain = false;
  let conn = null;
  let guestRoom = null;
  let pendTimer = 0;
  let lateTimer = 0;
  let asking = null;
  // 발표 키로 큰 QR을 불렀다. 방이 이어지면 연다
  let bigQr = false;
  // 가게 화면: 저녁 번호('처음부터'마다 바뀐다)와 휴대폰마다 마지막으로 바란 예약(판정 중에 온 것도 다음 예약 단계에 넣는다)
  let evening = 0;
  let wishes = {};

  // ---------- 저장 ----------
  function store() {
    try { return window.sessionStorage; } catch (e) { return null; }
  }
  function load() {
    const s = store();
    if (!s) return {};
    try { return JSON.parse(s.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function save() {
    const s = store();
    if (!s) return;
    try {
      const data = guestRoom ? { state: null, visitor: view.visitor, room: null }
        : { state, visitor: view.visitor, owner: view.owner, together: view.together, step: view.step, room: roomCode, ev: evening, wishes, review: view.review || null };
      s.setItem(KEY, JSON.stringify(data));
    } catch (e) { /* 저장이 막혀 있어도 화면은 그대로 쓴다 */ }
  }
  function forget() {
    const s = store();
    if (!s) return;
    try { s.removeItem(KEY); } catch (e) { /* 지울 수 없으면 둔다 */ }
  }

  // 저장해 둔 상태는 A.alley.restore가 검사해서 되살린다. 맞지 않으면 null
  function revive(raw) {
    if (!raw || typeof A.alley.restore !== 'function') return null;
    try {
      const s = A.alley.restore(raw);
      // 예전 버전에서 저장한 입력 누락·한도 초과 결과를 판정으로 다시 보여 주지 않는다.
      if (s && !A.alley.canAdvance(s) && s.phase !== 'condition') return null;
      return s && s.phase === 'intro' ? A.alley.setRole(A.alley.setPhase(s, 'pledge'), 'guest') : s;
    } catch (e) { return null; }
  }

  // QR을 다시 찍으면 새 탭이 열린다. 같은 방에서는 같은 손님으로 이어져 한 사람이 두 명으로 세이지 않는다
  function roomVisitor(code) {
    const key = KEY + ':guest';
    try {
      const old = JSON.parse(window.localStorage.getItem(key) || 'null');
      if (old && old.room === code && A.alley.isVisitor(old.visitor)) return old.visitor;
      window.localStorage.setItem(key, JSON.stringify({ room: code, visitor: view.visitor }));
    } catch (e) { /* 저장이 막혀 있으면 이 탭에서만 같은 손님이다 */ }
    return view.visitor;
  }

  function newVisitor() {
    const a = new Uint32Array(2);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
    else { a[0] = Math.floor(Math.random() * 4294967295); a[1] = Math.floor(Math.random() * 4294967295); }
    return 'v' + a[0].toString(36) + a[1].toString(36);
  }

  // ---------- 지도 ----------
  function mountMap(hostEl) {
    if (!A.mapview || !A.map || typeof A.mapview.mount !== 'function') return null;
    try { return A.mapview.mount(hostEl, { onShop, onCenter: (x, y) => act.center(x, y), onRadius: (m, up) => act.edge(m, up), onStray() { view.strayed = true; render(); } }); } catch (e) { return null; }
  }
  // 손님이 모이는 동안 패널의 숫자만 다시 그린다
  function tick() {
    try { A.ui.tick(shown(), view); } catch (e) { /* 다음 update가 맞춘다 */ }
  }
  // '내 가게'는 사장님 화면에서만 표시한다. 손님으로 보면 어느 가게도 내 가게가 아니다
  const ownsShop = () => state.role === 'shop' && view.room.mode !== 'guest';
  // 범위는 혼자 하는 손님의 예약 화면에서만 바꾼다
  const canPlace = () => !guestRoom && state.phase === 'pledge' && state.role === 'guest' && !view.owner && !view.together;
  // 화면과 지도에 보일 밤: 보통은 지금 밤, '다른 가게에 예약했다면'을 보는 동안에는 그 밤
  const shown = () => (view.other ? view.other.state : state);

  function syncMap() {
    // 손님이 찾는 말: 지도가 A.search.matches()로 맞지 않는 가게를 흐리게 한다
    if (A.search && typeof A.search.sync === 'function') A.search.sync(shown(), view);
    if (!ctl) return;
    const room = view.room;
    view.owns = ownsShop();
    view.reduced = reduced;
    view.waiting = room.mode === 'guest' && (!room.ready || room.early || room.status === 'gone');
    // 방에 들어왔지만 어느 범위인지 아직 모르는 휴대폰
    view.unknown = room.mode === 'guest' && !room.ready;
    view.inset = A.ui.inset();
    try { ctl.sync(shown(), view); } catch (e) { /* 지도가 없어도 목록으로 할 수 있다 */ console.error(e); }
  }

  function onShop(id) {
    if (!state || state.phase !== 'pledge' || !A.alley.shopOf(state, id)) return;
    const active = document.activeElement;
    const back = active && active !== document.body ? active : null;
    view.card = id;
    A.ui.openCard(id, back);
    syncMap();
    if (A.fx && A.fx.sync) A.fx.sync(shown(), view);
  }
  function closeCard(restore) {
    if (!view.card) return;
    view.card = null;
    A.ui.closeCard(restore);
    syncMap();
  }

  // ---------- 17시부터 20시 25분까지 손님이 모인다 ----------
  function clock(t) {
    const m = Math.round(t * 41) * 5;
    return (17 + Math.floor(m / 60)) + ':' + String(m % 60).padStart(2, '0');
  }
  function startArrival() {
    stopArrival();
    view.clock = clock(1);
    if (reduced || !ctl) return;
    const t0 = performance.now();
    const me = { t: 0, raf: 0 };
    arrival = me;
    view.clock = clock(0);
    view.counts = A.alley.crowdAt(state, 0);
    const step = (now) => {
      if (arrival !== me) return;
      me.t = Math.min(1, Math.max(0, (now - t0) / ARRIVE_MS));
      const c = clock(me.t);
      if (c !== view.clock) { view.clock = c; A.ui.setClock(c); }
      if (me.t < 1) {
        const next = A.alley.crowdAt(state, me.t);
        if (JSON.stringify(next) !== JSON.stringify(view.counts)) {
          view.counts = next;
          syncMap();
          tick();
        }
        me.raf = window.requestAnimationFrame(step);
      } else {
        arrival = null;
        view.counts = null;
        syncMap();
        tick();
      }
    };
    me.raf = window.requestAnimationFrame(step);
  }
  function stopArrival() {
    view.counts = null;
    if (!arrival) return;
    window.cancelAnimationFrame(arrival.raf);
    arrival = null;
    view.clock = clock(1);
  }

  // ---------- 20시 30분 판정 ----------
  function startPlay(animate) {
    stopPlay();
    const j = state.result || A.alley.judge(state);
    if (!ctl || !animate) return;
    const ac = new AbortController();
    const me = { ac, safety: 0, done: null, opened: false };
    play = me;
    view.play = reduced ? null : { shown: 0 };
    // 가게가 켜지기 시작하면 패널은 결과로 간다. 지도는 끝까지 켠다
    const open = () => {
      if (play !== me || me.opened) return;
      me.opened = true;
      if (view.play) {
        view.play = null;
        render({ focus: true });
      }
    };
    const done = () => {
      if (play !== me) return;
      window.clearTimeout(me.safety);
      open();
      play = null;
      ctl.stop();
      syncMap();
    };
    me.done = done;
    me.safety = window.setTimeout(() => { ac.abort(); done(); }, PLAY_LIMIT_MS);
    let p = null;
    try {
      p = ctl.playJudge(j, {
        reduced,
        signal: ac.signal,
        onRound(i) {
          if (play !== me || !view.play || !j.rounds[i]) return;
          view.play.shown = Math.max(view.play.shown, i + 1);
          render();
        },
        onOpen: open
      });
    } catch (e) { p = null; }
    Promise.resolve(p).then(done, done);
  }
  function stopPlay() {
    if (play) {
      window.clearTimeout(play.safety);
      const was = play;
      play = null;
      was.ac.abort();
      ctl.stop();
    }
    view.play = null;
  }
  function skip() {
    if (!play) return;
    const me = play;
    me.ac.abort();
    me.done();
  }

  // ---------- 단계 ----------
  // still: 이미 본 결과로 돌아온 것이라 확인 장면을 다시 틀지 않는다
  function enter(from, to, initial, still) {
    if (to !== 'pledge') stopArrival();
    if (to !== 'result') stopPlay();
    if (to !== 'pledge') bigQr = false;
    closeCard(false);
    view.ask = null;
    view.other = null;
    view.strayed = false;
    if (to === 'condition') view.together = false;
    if (to === 'condition') view.clock = '16:00';
    if (to === 'pledge') {
      view.clock = clock(1);
      if (!initial && from === 'condition') startArrival();
    }
    if (to === 'result') {
      view.clock = '20:30';
      startPlay(!initial && !still);
    }
    if (to === 'report') view.clock = '20:30';
  }

  // 실제 밤만 보는 보고서(판정 없음)는 기록에도 그렇게 남긴다. 뒤로 가기로 돌아와도 판정하지 않는다
  const realOnly = (s) => s.phase === 'report' && !s.result;
  const hist = () => ({ phase: state.phase, role: state.role, real: realOnly(state), ev: evening, owner: view.owner, together: view.together });

  function render(o) {
    const opt = o || {};
    if (state.phase === 'pledge' && (state.role === 'shop' || view.together)) ensureHost();
    // 손님이 모이는 동안 새 예약도 그 시점의 수에 더해 보인다
    if (arrival) view.counts = A.alley.crowdAt(state, arrival.t);
    if (view.room.mode === 'host') view.room.phones = Object.keys(state.pledges).filter((v) => v !== view.visitor).length;
    view.canPlace = canPlace();
    // 후기의 답은 그 저녁, 그 가게에 온 것에만 붙는다 (FACTS_RULES A12). 새 저녁이면 nextEvening()이 지운다
    const rv = view.review;
    view.reviewed = rv && rv.ev === evening && state.visit && state.visit.step === 'here' && state.visit.id === rv.id ? rv.a : '';
    const fresh = A.ui.update(shown(), view);
    syncMap();
    if (A.fx && A.fx.sync) A.fx.sync(shown(), view);
    if (fresh && opt.focus) A.ui.focusTitle();
    else if (fresh && opt.roleChanged) A.ui.announceTitle();
    if (bigQr && view.room.mode === 'host' && view.room.status === 'open') { bigQr = false; A.ui.openBoard(); }
  }

  // 새 상태를 받아들이고 화면, 그림, 저장, 기록, 방송을 맞춘다
  function commit(next, o) {
    const opt = o || {};
    if (!next || next === state) return false;
    const prev = state;
    // 16시 조건을 새로 정하면 지난 손님의 선택과 이전 저녁 번호를 함께 만료시킨다.
    const replaced = prev.phase === 'condition' && next.phase === 'condition' &&
      next.pledges !== prev.pledges && (Object.keys(prev.pledges).length || Object.keys(wishes).length);
    if (replaced) {
      evening = nextEvening();
      wishes = {};
    }
    // 가게 화면이 예약 단계로 돌아오면 그사이 휴대폰이 바란 예약을 넣는다
    if (host && next.phase === 'pledge' && prev.phase !== 'pledge') next = applyWishes(next);
    state = next;
    if (!guestRoom && (next.phase === 'condition' || (next.phase === 'pledge' && next.role === 'shop'))) view.owner = true;
    const moved = prev.phase !== next.phase;
    if (moved) {
      view.why = '';
      enter(prev.phase, next.phase, false, !!opt.quiet);
    }
    save();
    if (!opt.quiet && !guestRoom) {
      try {
        if (opt.push && moved) window.history.pushState(hist(), '');
        else window.history.replaceState(hist(), '');
      } catch (e) { /* 기록을 못 남겨도 계속한다 */ }
    }
    render({ focus: moved, roleChanged: prev.role !== next.role });
    if (replaced) A.ui.announce('새 시연을 시작했어요. 이전 예약은 옮기지 않았어요.');
    publish();
    return true;
  }

  function go(phase) {
    if (guestRoom || !state) return;
    if (phase === state.phase) { back(); return; }
    // 첫 화면의 시간표에서 16시로 가면 사장님이 되어 새 저녁을 연다
    if (phase === 'condition' && canPlace()) { act.owner(); return; }
    let s = state;
    // 16시 조건은 가게의 화면이다
    if (phase === 'condition') s = A.alley.setRole(s, 'shop');
    s = A.alley.setPhase(s, phase);
    commit(s, { push: true });
  }

  function onPop(e) {
    const h = e.state;
    if (!h || !h.phase || h.phase === 'intro' || guestRoom) return;
    // 다른 가게에 예약한 밤에서 뒤로 가면 내 밤으로 돌아온다
    if (view.other) {
      try { window.history.pushState(hist(), ''); } catch (err) { /* 그대로 둔다 */ }
      back();
      return;
    }
    view.together = h.together === true;
    view.owner = h.owner === true;
    if (!commit(A.alley.revisit(state, h, h.ev === evening), { quiet: true })) render({ focus: true });
  }
  function back() {
    if (!view.other) return;
    view.other = null;
    render({ focus: true });
  }

  // ---------- 범위 ----------
  const bounds = () => A.place.bounds(A.maps && A.maps.seongsu);
  const held = () => Object.keys(state.pledges).length > 0;
  // 예약이 있으면 바꾸기 전에 먼저 묻는다(view.ask). why는 왜 이 자리인지 한 줄
  function setPlace(cx, cy, r, why) {
    if (!canPlace()) return;
    const at = A.place.make(cx, cy, r, bounds());
    view.why = why || '';
    view.ask = null;
    if (A.place.same(at, state.place)) render();
    else if (held()) { view.ask = at; render(); } else move(at);
  }
  // 새 범위는 새 저녁이다. 지난 범위의 예약은 남기지 않는다
  function move(at) {
    if (held()) evening = nextEvening();
    wishes = {};
    view.ask = null;
    view.strayed = false;
    closeCard(false);
    commit(A.alley.setPlace(state, at));
  }
  function atStation(why) {
    setPlace(A.place.DEFAULT.cx, A.place.DEFAULT.cy, state.place.r, why);
    if (view.ask) return;
    view.strayed = false;
    if (ctl) ctl.recenter();
    render();
  }
  function stopAsking() {
    if (!asking) return;
    window.clearTimeout(asking.timer);
    asking = null;
    view.locating = false;
  }
  // 위치는 단추를 누른 때에만 묻는다. 읽자마자 100m 칸으로 줄인 자리만 남기고, 정확한 값은 어디에도 두지 않는다
  function locate() {
    if (asking || !canPlace()) return;
    const c = A.copy.place;
    const geo = window.navigator && window.navigator.geolocation;
    if (!geo) { atStation(c.refused); return; }
    const me = { timer: 0 };
    asking = me;
    view.locating = true;
    const end = (then) => { if (asking === me) { stopAsking(); then(); } };
    me.timer = window.setTimeout(() => end(() => atStation(c.late)), ASK_MS);
    geo.getCurrentPosition((pos) => end(() => {
      const at = A.place.locate(pos.coords.latitude, pos.coords.longitude, bounds());
      if (A.way && A.way.me) A.way.me(at);
      if (at) setPlace(at.x, at.y, state.place.r, c.found); else atStation(c.outside);
    }), (e) => end(() => atStation(e && e.code === 3 ? c.late : c.refused)), { timeout: LOCATE_MS, maximumAge: 60000 });
    if (asking) render();
  }

  function pledgeTo(id) {
    if (guestRoom) {
      // 가게 화면과 이어져 있고 예약 단계일 때만 예약한다. 그 밖에는 아무것도 바뀌지 않는다
      if (!canPledge()) return;
      guestRoom.pending = { s: id || null, at: Date.now() };
      view.room.missed = false;
      watchPending();
      try { conn.pledge(id || null, guestRoom.ev); } catch (e) { /* 다음 상태에서 가게의 예약을 따른다 */ }
    }
    // 카드에서 예약하면 카드를 닫아 다음 단추(결과 보기)가 보이게 한다
    if (id) closeCard(true);
    view.ask = null;
    view.why = '';
    view.sample = '';
    const s = id ? A.alley.pledge(state, view.visitor, id) : A.alley.cancel(state, view.visitor);
    // 읽어 주는 말: 카페 A에 예약했어요 (FACTS_RULES A9의 정해진 말)
    if (commit(s) && id) A.ui.announce(A.copy.guest.promised(A.alley.label(A.alley.shopOf(state, id))));
  }

  // 새 저녁: 성수역의 처음 범위, 손님의 예약 화면
  const newNight = () => A.alley.setRole(A.alley.create(), 'guest');
  function restart(stay) {
    if (guestRoom) { leaveRoom(); return; }
    forget();
    stopAsking();
    view.owner = false;
    view.together = stay === true;
    view.why = '';
    view.sample = '';
    // 처음부터(발표의 1 키 포함)는 찾는 말과 후기의 답도 지운다
    view.word = '';
    view.review = null;
    // 새 저녁은 예약금 없음(기본)과 '안 온 것으로 해 보기'의 처음에서 시작한다 (FACTS_ADD A16)
    if (A.noshow && A.noshow.reset) A.noshow.reset();
    state = newNight();
    enter(null, state.phase, true);
    // 같은 방에서 새 저녁을 연다. 코드와 QR, 이어진 휴대폰은 그대로이고 지난 저녁의 예약은 없다
    evening = nextEvening();
    wishes = {};
    try { window.history.pushState(hist(), ''); } catch (e) { /* 그대로 둔다 */ }
    render();
    if (A.ui.resetPanel) A.ui.resetPanel();
    A.ui.focusTitle();
    if (ctl) ctl.recenter();
    save();
    publish();
  }

  // ---------- 여러 휴대폰이 한 골목에 ----------
  function roomOk() {
    try { return !!(A.room && typeof A.room.available === 'function' && A.room.available()); } catch (e) { return false; }
  }
  function qrSvg(link) {
    if (!A.qr || typeof A.qr.svg !== 'function') return '';
    try { return A.qr.svg(link, { label: A.copy.shop.qrTitle }); } catch (e) { return ''; }
  }
  function ensureHost() {
    if (host || guestRoom || !roomOk()) return;
    try {
      roomCode = roomCode || A.room.newCode();
      const link = A.room.link(roomCode);
      view.room = { mode: 'host', code: roomCode, link, svg: qrSvg(link), people: 0, status: 'connecting' };
      host = A.room.host(roomCode, {
        onPledge(v, shopId, ev) {
          if (v === view.visitor) return;
          // 새 저녁을 막 연 사이에 닿은 지난 저녁의 예약은 받지 않는다
          if (Number.isSafeInteger(ev) && ev !== evening) return;
          if (!(v in wishes) && Object.keys(wishes).length >= WISH_MAX) return;
          wishes[v] = shopId || null;
          if (state.phase === 'pledge') { if (!commit(applyWishes(state))) save(); } else save();
        },
        onPeople(n) {
          view.room.people = Number.isInteger(n) && n > 0 ? n : 0;
          render();
        },
        onStatus(st) {
          if (view.room.mode !== 'host' || view.room.status === st) return;
          view.room.status = st;
          watchLate();
          render();
        }
      });
      watchLate();
    } catch (e) {
      host = null;
      view.room = { mode: 'solo' };
      return;
    }
    save();
    publish();
  }
  // 이어지지 않은 채 LATE_MS가 지나면 그렇다고 알린다. 잇기는 계속하고, 이어지면 QR이 다시 나온다
  function watchLate() {
    window.clearTimeout(lateTimer);
    if (view.room.status === 'open') { view.room.late = false; return; }
    if (view.room.late) return;
    lateTimer = window.setTimeout(() => {
      if (view.room.mode !== 'host' || view.room.status === 'open') return;
      view.room.late = true;
      render();
    }, LATE_MS);
  }
  function publish() {
    if (!host) return;
    if (pubTimer) { pubAgain = true; return; }
    try { host.publish(A.alley.pack(state, evening)); } catch (e) { /* 다음 변화 때 다시 보낸다 */ }
    pubTimer = window.setTimeout(() => {
      pubTimer = 0;
      if (pubAgain) { pubAgain = false; publish(); }
    }, PUBLISH_MS);
  }
  // 탭을 닫거나 떠날 때 휴대폰에 바로 알린다. 방 코드는 남겨 다시 열 때(새로 고침 포함) 같은 방을 연다
  function closeHost() {
    if (host) { try { host.close(); } catch (e) { /* 이미 닫혔다 */ } }
    host = null;
    window.clearTimeout(pubTimer);
    pubTimer = 0;
    pubAgain = false;
  }
  function nextEvening() {
    view.sample = '';
    view.review = null;
    return Math.max(evening + 1, Math.floor(Date.now() / 1000));
  }
  // 휴대폰이 바란 예약을 지금 상태에 넣는다 (예약 단계에서만 바뀐다)
  function applyWishes(s) {
    let out = s;
    Object.keys(wishes).forEach((v) => {
      out = wishes[v] ? A.alley.pledge(out, v, wishes[v]) : A.alley.cancel(out, v);
    });
    return out;
  }

  function joinRoom(parsed) {
    // ready: 이어진 뒤 가게 화면의 상태를 받았는지, early: 가게 화면이 아직 처음이나 16시 조건에 있는지
    guestRoom = { code: parsed.code, ev: null, ready: false, early: false, pending: null };
    view.visitor = roomVisitor(parsed.code);
    view.room = { mode: 'guest', status: 'connecting', ready: false, early: false };
    state = newNight();
    try {
      conn = A.room.join(parsed.code, view.visitor, {
        onState: fromHost,
        onStatus(st) {
          if (!guestRoom) return;
          view.room.status = st;
          // 다시 이어지면 막 누른 예약이 가게에 닿을 시간을 새로 준다
          if (st === 'open' && guestRoom.pending) { guestRoom.pending.at = Date.now(); watchPending(); }
          render();
        }
      });
    } catch (e) {
      conn = null;
      view.room.status = 'gone';
    }
  }
  function canPledge() {
    return !!(guestRoom && conn && guestRoom.ready && !guestRoom.early && view.room.status === 'open' && state.phase === 'pledge');
  }
  // 조용한 방에서는 가게의 새 상태가 오지 않는다. 시간이 지나면 마지막으로 받은 상태로 다시 맞춘다
  function watchPending() {
    window.clearTimeout(pendTimer);
    pendTimer = window.setTimeout(() => {
      if (guestRoom && guestRoom.pending && guestRoom.last && view.room.status === 'open') fromHost(guestRoom.last);
    }, PENDING_MS + 100);
  }
  // 가게 화면이 보낸 상태를 받는다. 이 손님의 예약은 가게가 가진 것(표 mark)을 따른다.
  // 막 누른 예약은 가게에 닿을 때까지(최대 PENDING_MS) 먼저 보여 주고, 닿지 않으면 가게의 것으로 돌아간다
  function fromHost(packed) {
    if (!guestRoom) return;
    let s = A.alley.unpack(packed);
    if (!s) return;
    guestRoom.last = packed;
    const ev = Number.isSafeInteger(packed.ev) ? packed.ev : null;
    // 새 저녁: 지난 저녁의 예약은 잊는다
    if (ev !== guestRoom.ev) { guestRoom.pending = null; view.room.missed = false; }
    guestRoom.ev = ev;
    guestRoom.ready = true;
    guestRoom.early = packed.phase === 'intro' || packed.phase === 'condition' || (packed.phase === 'report' && packed.judged === false);
    view.room.ready = true;
    view.room.early = guestRoom.early;
    // 가게 화면이 판정 전이거나 판정 없는 보고서에 있으면 예약 화면에서 기다린다
    s = A.alley.forGuest(s);
    const marks = packed.mark && typeof packed.mark === 'object' ? packed.mark : {};
    const me = A.alley.tag(view.visitor);
    const truth = me && Object.prototype.hasOwnProperty.call(marks, me) ? marks[me] : null;
    if (truth) s = A.alley.adopt(s, view.visitor, truth);
    const p = guestRoom.pending;
    if (p && p.s === truth) guestRoom.pending = null;
    else if (p && s.phase === 'pledge' && Date.now() - p.at > PENDING_MS) {
      // 닿지 않은 예약은 가게의 것으로 돌아간다. 왜 바뀌었는지 한 줄로 알린다
      guestRoom.pending = null;
      guestRoom.lostWish = p.s;
      view.room.missed = true;
    }
    // 늦게라도 닿았거나 판정이 끝났으면 그 알림은 지운다
    if (view.room.missed && (s.phase !== 'pledge' || truth === guestRoom.lostWish)) view.room.missed = false;
    if (guestRoom.pending) {
      if (s.phase === 'pledge') s = guestRoom.pending.s ? A.alley.pledge(s, view.visitor, guestRoom.pending.s) : A.alley.cancel(s, view.visitor);
    } else if (conn && typeof conn.align === 'function') {
      try { conn.align(truth, ev); } catch (e) { /* 다음 상태에서 다시 맞춘다 */ }
    }
    if (!commit(s, { quiet: true })) render();
  }
  function leaveRoom() {
    if (conn) { try { conn.close(); } catch (e) { /* 이미 닫혔다 */ } }
    conn = null;
    guestRoom = null;
    view.room = { mode: 'solo' };
    try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* 그대로 둔다 */ }
    restart();
  }

  // ---------- 패널이 부르는 일 ----------
  const act = {
    // 범위: 내 위치, 성수역, 지도에서 누른 자리, 크기
    here: locate,
    station(name) {
      stopAsking();
      const st = name && A.place.stations(A.maps && A.maps.seongsu).find((s) => s.name === name);
      if (!st || (st.x === A.place.DEFAULT.cx && st.y === A.place.DEFAULT.cy)) { atStation(''); return; }
      setPlace(st.x, st.y, state.place.r, A.copy.place.atStation(st.name));
      if (!view.ask && ctl) ctl.recenter();
    },
    stations: () => A.place.stations(A.maps && A.maps.seongsu).map((s) => s.name),
    // 공원이나 강을 누르면 가까운 길로 옮기고 그렇다고 말한다
    center(x, y) {
      const at = A.place.make(x, y, state.place.r, bounds());
      setPlace(x, y, state.place.r, Math.hypot(at.cx - x, at.cy - y) > A.place.OFF_ROAD / 2 ? A.copy.place.moved : A.copy.place.again);
    },
    bigger: () => setPlace(state.place.cx, state.place.cy, A.place.bigger(state.place.r, view.step, bounds())),
    smaller: () => setPlace(state.place.cx, state.place.cy, A.place.smaller(state.place.r, view.step)),
    // up: 가장자리를 화면 밖으로 당겨 지도가 저절로 작아지는 동안에는 단위의 위쪽으로 맞춘다(놓은 뒤에 지도가 되돌아 커지지 않게)
    edge: (m, up) => setPlace(state.place.cx, state.place.cy, A.place.snapRadius(up ? Math.ceil(m / view.step - 1e-6) * view.step : m, view.step, bounds())),
    widen: () => setPlace(state.place.cx, state.place.cy, A.place.DEFAULT.r),
    // 손님 첫 화면의 찾기: 적는 대로 목록과 지도를 다시 그린다
    search(word) {
      const w = typeof word === 'string' ? word.slice(0, 80) : '';
      if (!canPlace() || w === view.word) return;
      view.word = w;
      render();
    },
    range(r, step) { view.step = step; setPlace(state.place.cx, state.place.cy, r); save(); },
    move() { if (view.ask) move(view.ask); },
    keep() { view.ask = null; render(); },
    zoom(k) { if (ctl) ctl.zoom(k); },
    recenter() { view.strayed = false; if (ctl) ctl.recenter(); },
    // 보고서의 끝에서 고른 다음 밤
    next(id) {
      if (guestRoom || !state.result) return;
      if (id === 'rest') { restart(); return; }
      const s = A.decide.next(state, id);
      evening = nextEvening();
      wishes = {};
      commit(s, { push: true });
    },
    // 여럿이 같이: 같은 골목에 휴대폰이 들어올 큰 QR을 보인다
    together() {
      if (!canPlace()) return;
      view.together = true;
      view.why = '';
      view.ask = null;
      try { window.history.pushState(hist(), ''); } catch (e) { /* 그대로 둔다 */ }
      save();
      render({ focus: true });
    },
    // 이번에는 사장님: 16시 조건부터. 손님으로 한 예약이 있으면 새 저녁을 열고 남기지 않는다
    owner() {
      if (guestRoom) return;
      const at = state.place;
      if (state.phase !== 'pledge' || held()) {
        restart();
        setPlace(at.cx, at.cy, at.r);
      }
      commit(A.alley.setPhase(A.alley.setRole(state, 'shop'), 'condition'), { push: true });
    },
    // 내 예약만 다른 가게로 옮긴 밤을 보고 돌아온다
    other() {
      if (guestRoom || state.phase !== 'result' || view.other) return;
      skip();
      view.other = A.alley.elsewhere(state, view.visitor);
      render({ focus: true });
    },
    // 사장님의 꺼진 밤: 내 가게에 손님 한 명이 더 예약한 밤을 보고, 거기서 다음 날 보고서로 간다
    more() {
      if (guestRoom || state.phase !== 'result' || view.other || !view.owner) return;
      const o = A.alley.oneMore(state);
      if (!o) return;
      skip();
      view.other = o;
      render({ focus: true });
    },
    moreReport() {
      if (guestRoom || !view.other || !view.other.more) return;
      commit(A.alley.setPhase(view.other.state, 'report'), { push: true });
    },
    back,
    // 판정 없이 성수의 실제 밤만 본다
    nights() {
      if (!canPlace()) return;
      commit(A.alley.setPhase(A.alley.setPhase(state, 'intro'), 'report'), { push: true });
      A.ui.scrollToReal();
    },
    role(r) {
      if (guestRoom) return;
      const s = A.alley.setRole(state, r);
      commit(s, { push: s.phase !== state.phase });
    },
    phase: (p) => go(p),
    // 시간표에서 결과나 보고서로 바로 가면, 한 명이 모자란 가게에 예약한 밤을 예시로 보인다. 빈 밤을 보이지 않는다
    stop(p) {
      const d = canPlace() && !held() && (p === 'result' || p === 'report') ? A.guest.pick(state, view) : null;
      if (d && d.helps > 0) { pledgeTo(d.id); view.sample = d.label; }
      go(p);
    },
    restart,
    setMy: (patch) => commit(A.alley.setMy(state, patch)),
    setCondition: (patch) => commit(A.alley.setCondition(state, patch)),
    useSuggestion: () => commit(A.alley.useSuggestion(state)),
    submit() {
      if (!A.alley.canAdvance(state)) return;
      commit(A.alley.setPhase(state, 'pledge'), { push: true });
    },
    pledge: (id) => pledgeTo(id),
    cancel: () => pledgeTo(null),
    crowd: (id, n) => { if (!guestRoom) commit(A.alley.addCrowd(state, id, n)); },
    judge: () => go('result'),
    skip,
    report: () => go('report'),
    retry: () => go('pledge'),
    // 결과를 본 뒤: 나섰어요, 왔어요 (화면에서 해 보는 예시)
    visit: (step) => { if (!guestRoom) commit(A.alley.setVisit(state, view.visitor, step)); },
    // 가게에 온 뒤의 후기 한 번 (FACTS_RULES A12). 상태(state)가 아니라 이 화면의 보기에만 남아 어떤 수도 바꾸지 않는다
    review(a) {
      if (guestRoom || view.reviewed || !A.guest || !A.guest.canReview || !A.guest.canReview(state, view)) return;
      if (!A.copy.review.answers.some((x) => x.id === a)) return;
      view.review = { ev: evening, id: state.visit.id, a };
      render();
      // 새로 고침해도 같은 저녁에는 다시 묻지 않게 이 탭의 저장(sessionStorage)에도 남긴다
      save();
    },
    // 꺼진 밤 다음: 내 예약을 다른 가게로 옮겨 다시 본다
    swap(id) {
      if (guestRoom || state.phase !== 'result') return;
      // 꺼진 밤의 기록 자리를 새 예약으로 바꿔, 뒤로 가면 예약 화면이 나오게 한다
      commit(A.alley.setPhase(state, 'pledge'), { quiet: true });
      pledgeTo(id);
      go('result');
    },
    // 꺼진 밤 다음: 가게가 더 들어오는 범위로 새 저녁을 연다
    wider() {
      const at = guestRoom ? null : A.place.wider(state.place, bounds());
      if (!at) return;
      evening = nextEvening();
      wishes = {};
      // 내가 예약한 가게는 넓힌 범위에도 있다. 예약을 그대로 가져간다
      const mine = state.pledges[view.visitor];
      let s = A.alley.setRole(A.alley.create(at), 'guest');
      if (mine && A.alley.shopOf(s, mine)) s = A.alley.pledge(s, view.visitor, mine);
      view.sample = '';
      commit(s, { push: true });
    },
    payments: (n) => commit(A.alley.setPayments(state, n)),
    // 휴대폰이 들어와 있으면 같은 큰 QR 화면에서 새 저녁을 연다
    again: () => restart(!!(host && view.together && view.room.people > 0)),
    sources: () => A.ui.openSources(),
    closeCard,
    alone: () => leaveRoom()
  };

  function start() {
    const root = document.getElementById('app');
    if (!root) return;
    if (!A.alley || !A.ui || !A.copy || !A.suggest || !A.place || !A.guest || typeof globalThis.lightAlley !== 'function') {
      // 로드 실패를 실제 미점등으로 표시하면 가게의 판단 근거가 바뀐다.
      const box = document.createElement('main');
      box.className = 'screen';
      box.setAttribute('role', 'alert');
      const title = document.createElement('h1');
      title.className = 'title';
      title.textContent = '화면을 불러오지 못했어요';
      const help = document.createElement('p');
      help.className = 'sub';
      help.textContent = '연결 상태를 확인해 주세요. 결과는 아직 내지 않았어요.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-main';
      retry.textContent = '다시 불러오기';
      retry.addEventListener('click', () => window.location.reload());
      box.append(title, help, retry);
      root.className = 'load-error';
      root.replaceChildren(box);
      return;
    }
    if (A.brand) document.title = A.brand.title;
    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    reduced = !!(mq && mq.matches);
    if (mq && mq.addEventListener) mq.addEventListener('change', () => { reduced = mq.matches; });

    const saved = load();
    view.owner = saved.owner === true;
    view.together = saved.together === true;
    if (Number.isInteger(saved.step) && saved.step >= A.place.R_MIN && saved.step % A.place.SNAP === 0) view.step = saved.step;
    view.visitor = A.alley.isVisitor(saved.visitor) ? saved.visitor : newVisitor();
    roomCode = typeof saved.room === 'string' ? saved.room : null;
    let parsed = null;
    if (roomOk() && typeof A.room.parse === 'function') {
      try { parsed = A.room.parse(window.location.hash); } catch (e) { parsed = null; }
    }

    const ui = A.ui.init(root, act);
    if (A.present && A.present.on(window.location.search)) {
      A.present.mount({ act, judged: () => !!state.result, openQr() { bigQr = true; render(); }, closeQr() { bigQr = false; } });
    }
    ctl = mountMap(ui.sceneHost);
    if (A.realMode && typeof A.realMode.mount === 'function') {
      A.realMode.mount({ root, ui, ctl, syncDemo: () => syncMap(), inset: () => A.ui.inset() });
    }
    // 화면, 알약, 아래 판의 크기가 바뀌면 지도를 가려지지 않은 자리에 다시 맞춘다
    if (typeof ResizeObserver === 'function') {
      let raf = 0;
      const ro = new ResizeObserver(() => {
        window.cancelAnimationFrame(raf);
        raf = window.requestAnimationFrame(() => {
          if (A.realMode && A.realMode.isActive && A.realMode.isActive()) A.realMode.resize();
          else if (state) syncMap();
        });
      });
      [ui.stage, ui.overlay, ui.panel].forEach((el) => { if (el) ro.observe(el); });
    }
    if (parsed && parsed.code) joinRoom(parsed);
    else {
      state = revive(saved.state) || newNight();
      evening = Number.isSafeInteger(saved.ev) && saved.ev > 0 ? saved.ev : nextEvening();
      wishes = readWishes(saved.wishes);
      // 같은 저녁의 후기 답만 되살린다. 저녁 번호와 가게가 맞지 않으면 render()가 무시한다
      view.review = readReview(saved.review);
    }

    enter(null, state.phase, true);
    if (!guestRoom) {
      try { window.history.replaceState(hist(), ''); } catch (e) { /* 그대로 둔다 */ }
    }
    window.addEventListener('popstate', onPop);
    // 저장된 방이 있으면 어느 단계에서든 바로 다시 연다
    if (!guestRoom && roomCode) ensureHost();
    window.addEventListener('pagehide', () => { if (host) closeHost(); });
    window.addEventListener('pageshow', (e) => {
      if (e && e.persisted && !guestRoom && roomCode && !host) { ensureHost(); render(); }
    });
    render();
    save();
    if (A.tour && typeof A.tour.maybeAutoOpen === 'function') {
      A.tour.maybeAutoOpen({ present: !!(A.present && A.present.on(window.location.search)), guestRoom: !!guestRoom });
    }
  }
  function readReview(raw) {
    if (!raw || typeof raw !== 'object' || !Number.isSafeInteger(raw.ev) || typeof raw.id !== 'string') return null;
    if (!A.copy.review.answers.some((x) => x.id === raw.a)) return null;
    return { ev: raw.ev, id: raw.id, a: raw.a };
  }
  function readWishes(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).slice(0, 1000).forEach((v) => {
      const id = raw[v];
      if (A.alley.isVisitor(v) && (id === null || (typeof id === 'string' && !!A.alley.shopOf(state, id)))) out[v] = id;
    });
    return out;
  }

  A.main = { start };
  if (typeof module !== 'undefined') module.exports = A.main;
  if (typeof document !== 'undefined' && document.getElementById && typeof module === 'undefined') start();
})(globalThis.Alley = globalThis.Alley || {});
