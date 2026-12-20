// 여러 휴대폰이 한 골목에 같이 들어온다. Supabase Realtime의 브로드캐스트를 라이브러리 없이 직접 말한다.
// 프로토콜은 Phoenix 1.0.0 (글 한 건이 JSON 객체 하나)이다.
// 방 하나에 주제가 둘 있다.
//   <code>-down : 가게(호스트)가 골목 상태를 보내고 손님 모두가 웹소켓으로 듣는다.
//   <code>-up   : 손님이 HTTP 브로드캐스트로 보내고 가게 하나만 웹소켓으로 듣는다.
//                 손님은 이 주제에 들어오지 않으므로 다른 손님의 예약을 받지 않는다.
// 판정은 가게만 한다. 손님은 {v: 방문자 id, s: 가게 id|null, q: 예약 순번, e: 저녁 번호}만 보낸다.
// 가게가 '처음부터'로 새 저녁을 열면 저녁 번호가 바뀌고, 지난 저녁의 예약은 받지 않는다.
(function (A) {
  const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const CODE_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;
  const VISITOR_RE = /^[A-Za-z0-9_-]{1,64}$/;
  const SHOP_RE = /^[A-Za-z0-9]{1,8}$/;
  const HOST_RE = /^[A-Za-z0-9]{12}$/;
  const UP_EVENTS = ['hello', 'ping', 'pledge', 'bye'];
  const MAX_FRAME = 65536;   // 받는 글 한 건의 최대 길이 (글자)
  const MAX_STATE = 32768;   // 보내는 골목 상태의 최대 길이 (글자)
  const MAX_HOSTS = 50;      // 손님이 한 방에서 바꿔 따라가는 가게 화면 수의 상한
  const MAX_PEOPLE = 1000;   // 가게가 기억하는 손님 수의 상한

  // 시간 값(ms). 시험에서만 줄여 쓴다.
  const timing = {
    publish: 400,      // 상태를 보내는 가장 짧은 간격
    maxPublish: 5000,  // 사람이 많아도 이보다 늦게 보내지는 않는다 (새 손님이 8초 안에 받도록)
    budget: 35,        // 방 하나가 쓰는 초당 메시지 예산 (무료 요금제 100의 절반 아래에 여유를 둔다)
    life: 20000,       // 살아 있다는 신호 간격 (손님 ping, 가게의 상태 다시 보내기)
    away: 45000,       // 이 시간 동안 소식이 없으면 떠난 것으로 본다
    answer: 8000,      // 손님이 hello 뒤에 가게 답을 기다리는 시간
    heartbeat: 15000,  // Phoenix heartbeat 간격
    connect: 10000,    // 연결과 입장을 기다리는 시간
    probe: 4000,       // 깨어난 뒤 heartbeat 답을 기다리는 시간
    backoffMin: 500,   // 다시 잇기 첫 쉼
    backoffMax: 8000,  // 다시 잇기 가장 긴 쉼
    spread: 2000,      // 다시 이은 손님들이 hello를 한꺼번에 보내지 않도록 흩는 폭
    recount: 4000,     // 가게 화면이 새로 열리면 손님들이 이 폭 안에 흩어서 hello를 다시 보낸다
    sweep: 5000        // 떠난 손님을 정리하는 간격
  };

  const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  const isVisitor = (v) => typeof v === 'string' && VISITOR_RE.test(v) && v !== '__proto__';
  const isShop = (s) => s === null || (typeof s === 'string' && SHOP_RE.test(s));
  const isSeq = (n) => Number.isSafeInteger(n) && n >= 0;
  const isEve = (n) => n === null || isSeq(n);
  const now = () => Date.now();
  const keysAre = (o, list) => { const k = Object.keys(o); return k.length === list.length && list.every((x) => k.includes(x)); };

  function randomBytes(n) {
    const buf = new Uint8Array(n);
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }

  // 31자 중에서 고르되 치우치지 않게 248 이상은 버린다
  function randomFrom(alphabet, length) {
    const limit = 256 - (256 % alphabet.length);
    let out = '';
    while (out.length < length) {
      for (const b of randomBytes(length * 2)) {
        if (b < limit && out.length < length) out += alphabet[b % alphabet.length];
      }
    }
    return out;
  }

  // 화면 코드가 던진 오류가 연결 처리를 멈추지 않게 따로 던진다
  function call(fn, ...args) {
    if (typeof fn !== 'function') return;
    try { fn(...args); } catch (e) { setTimeout(() => { throw e; }, 0); }
  }

  function config() {
    const c = A.roomConfig;
    if (!isObj(c)) return null;
    const url = typeof c.url === 'string' ? c.url.trim().replace(/\/+$/, '') : '';
    const key = typeof c.key === 'string' ? c.key.trim() : '';
    if (!/^https?:\/\/[^\s/?#]+$/i.test(url) || !/^[\x21-\x7e]{1,4096}$/.test(key)) return null;
    return {
      ws: url.replace(/^http/i, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(key) + '&vsn=1.0.0',
      rest: url + '/realtime/v1/api/broadcast',
      key,
      // 예전 anon 키(JWT)만 토큰으로도 보낸다. sb_ 키는 apikey로만 쓴다
      token: /^[\w-]+\.[\w-]+\.[\w-]+$/.test(key) ? key : null
    };
  }

  // 휴대폰이 열 공개 주소. https만 받고, 시험용으로 이 컴퓨터(127.0.0.1, localhost)의 http도 받는다.
  // 주소 뒤의 ?나 #, 사용자 이름이 붙어 있으면 쓰지 않는다
  function publicBase() {
    const c = A.roomConfig;
    const raw = isObj(c) && typeof c.publicBase === 'string' ? c.publicBase.trim() : '';
    if (!raw || raw.length > 2048 || typeof URL !== 'function') return null;
    let u;
    try { u = new URL(raw); } catch (e) { return null; }
    const here = u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/i.test(u.hostname);
    if (!(u.protocol === 'https:' || here) || u.username || u.password || u.search || u.hash || /[?#]/.test(raw)) return null;
    return u.href;
  }

  // 이 페이지가 http나 https로 열렸는가. 내려받은 파일(file://)로 열면 아니다
  const served = () => { const loc = globalThis.location; return !!(loc && /^https?:$/.test(String(loc.protocol))); };

  // 파일로 연 노트북도 방을 열 수 있다. 휴대폰은 그 파일을 열 수 없으니 공개 주소가 있을 때만이다
  function available() {
    const loc = globalThis.location;
    return !!(config() && loc && (served() || (String(loc.protocol) === 'file:' && publicBase())) &&
      typeof globalThis.WebSocket === 'function' && typeof globalThis.fetch === 'function' && globalThis.crypto);
  }

  function newCode() {
    return randomFrom(ALPHABET, 6);
  }

  // 휴대폰이 찍을 주소. 파일로 열었으면 공개 주소로 만든다. http와 https에서는 지금 주소 그대로다
  function link(code) {
    const loc = globalThis.location;
    const pub = served() ? null : publicBase();
    const base = pub || (loc ? String(loc.href).split('#')[0].split('?')[0] : '');
    return base + '#r=' + (CODE_RE.test(code) ? code : '');
  }

  function parse(hash) {
    if (typeof hash !== 'string' || hash.length > 200) return null;
    let params;
    try { params = new URLSearchParams(hash.replace(/^#/, '')); } catch (e) { return null; }
    const code = String(params.get('r') || '').toUpperCase();
    return CODE_RE.test(code) ? { code } : null;
  }

  // 시간표 하나. 닫을 때 남은 타이머를 한 번에 지운다
  function clock() {
    const ids = new Set();
    return {
      later(fn, ms) {
        const id = setTimeout(() => { ids.delete(id); fn(); }, Math.max(0, ms));
        ids.add(id);
        return id;
      },
      cancel(id) { if (id != null && ids.has(id)) { clearTimeout(id); ids.delete(id); } return null; },
      clear() { ids.forEach((id) => clearTimeout(id)); ids.clear(); },
      size() { return ids.size; }
    };
  }

  // 휴대폰이 깨어나거나 망이 돌아오면 알린다
  function wakeWatch(onWake) {
    const doc = typeof document !== 'undefined' && document.addEventListener ? document : null;
    const win = typeof globalThis.addEventListener === 'function' ? globalThis : null;
    let hiddenAt = 0;
    const onVisible = () => {
      if (!doc) return;
      if (doc.visibilityState === 'hidden') { hiddenAt = now(); return; }
      const slept = hiddenAt ? now() - hiddenAt : 0;
      hiddenAt = 0;
      onWake(slept);
    };
    const onOnline = () => onWake(Infinity);
    const onShow = (e) => { if (e && e.persisted) onWake(Infinity); };
    if (doc) doc.addEventListener('visibilitychange', onVisible);
    // 인터넷이 끊기면 다음 heartbeat를 기다리지 않고 바로 확인한다
    if (win) { win.addEventListener('offline', onOnline); win.addEventListener('online', onOnline); win.addEventListener('pageshow', onShow); }
    return () => {
      if (doc) doc.removeEventListener('visibilitychange', onVisible);
      if (win) { win.removeEventListener('offline', onOnline); win.removeEventListener('online', onOnline); win.removeEventListener('pageshow', onShow); }
    };
  }

  // 웹소켓 하나로 주제 여러 개에 들어가 있는다. 끊기면 쉬었다가 스스로 다시 잇는다.
  // on: { open() 모든 주제에 들어감, lost() 끊김, message(name, event, payload) }
  function channelSocket(cfg, names, on) {
    const t = clock();
    let ws = null, ref = 0, tries = 0, stopped = false, up = false;
    let joinRefs = {}, joined = new Set(), beatRef = null;
    let beatTimer = null, connectTimer = null, retryTimer = null, probeTimer = null;
    const nextRef = () => String(++ref);

    function send(msg) {
      if (!ws || ws.readyState !== 1) return false;
      try { ws.send(JSON.stringify(msg)); return true; } catch (e) { return false; }
    }

    function teardown() {
      beatTimer = t.cancel(beatTimer);
      connectTimer = t.cancel(connectTimer);
      probeTimer = t.cancel(probeTimer);
      retryTimer = t.cancel(retryTimer);
      const old = ws;
      ws = null; up = false; joined = new Set(); joinRefs = {}; beatRef = null;
      if (old) {
        old.onopen = old.onmessage = old.onclose = old.onerror = null;
        try { if (old.readyState < 2) old.close(1000); } catch (e) { /* 이미 닫힘 */ }
      }
    }

    function open() {
      if (stopped) return;
      teardown();
      let sock;
      try { sock = new WebSocket(cfg.ws); } catch (e) { lost(); return; }
      ws = sock;
      connectTimer = t.later(() => { if (!up) lost(); }, timing.connect);
      sock.onopen = () => {
        names.forEach(join);
        beatTimer = t.later(beat, timing.heartbeat);
      };
      sock.onmessage = (ev) => receive(ev.data);
      sock.onclose = () => { if (ws === sock) lost(); };
      sock.onerror = () => { if (ws === sock) lost(); };
    }

    function join(name) {
      const r = nextRef();
      joinRefs[name] = r;
      const payload = {
        config: { broadcast: { ack: false, self: false }, presence: { enabled: false, key: '' }, postgres_changes: [], private: false }
      };
      if (cfg.token) payload.access_token = cfg.token;
      send({ topic: 'realtime:' + name, event: 'phx_join', payload, ref: r, join_ref: r });
    }

    // 지난 heartbeat에 답이 없었으면 끊긴 것으로 본다
    function beat() {
      if (beatRef) { lost(); return; }
      beatRef = nextRef();
      send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: beatRef });
      beatTimer = t.later(beat, timing.heartbeat);
    }

    function receive(data) {
      if (typeof data !== 'string' || data.length > MAX_FRAME) return;
      let m;
      try { m = JSON.parse(data); } catch (e) { return; }
      if (!isObj(m) || typeof m.topic !== 'string' || typeof m.event !== 'string' || !isObj(m.payload)) return;
      if (m.topic === 'phoenix') {
        if (m.event === 'phx_reply' && beatRef && m.ref === beatRef) { beatRef = null; probeTimer = t.cancel(probeTimer); }
        return;
      }
      if (m.topic.indexOf('realtime:') !== 0) return;
      const name = m.topic.slice(9);
      if (!Object.prototype.hasOwnProperty.call(joinRefs, name)) return;
      if (m.event === 'phx_reply') {
        if (m.ref !== joinRefs[name] || joined.has(name)) return;
        if (m.payload.status !== 'ok') { lost(); return; }
        joined.add(name);
        if (joined.size === names.length) {
          up = true; tries = 0;
          connectTimer = t.cancel(connectTimer);
          on.open();
        }
        return;
      }
      if (m.event === 'phx_error' || m.event === 'phx_close') {
        if (m.join_ref == null || m.join_ref === joinRefs[name]) lost();
        return;
      }
      const p = m.payload;
      if (m.event === 'broadcast' && joined.has(name) && p.type === 'broadcast' &&
          typeof p.event === 'string' && p.event.length <= 32 && isObj(p.payload)) {
        on.message(name, p.event, p.payload);
      }
    }

    // 0.5초에서 시작해 두 배씩, 8초까지 쉬었다가 다시 잇는다. 여럿이 한꺼번에 몰리지 않게 조금 흩는다
    function lost() {
      if (stopped) return;
      teardown();
      on.lost();
      const base = Math.min(timing.backoffMax, timing.backoffMin * Math.pow(2, Math.min(tries, 10)));
      tries += 1;
      retryTimer = t.later(open, Math.min(timing.backoffMax, Math.round(base * (1 + Math.random() * 0.25))));
    }

    return {
      start() { open(); },
      ready() { return up && !!ws && ws.readyState === 1; },
      push(name, event, payload) {
        if (!up || !joined.has(name)) return false;
        return send({ topic: 'realtime:' + name, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: nextRef(), join_ref: joinRefs[name] });
      },
      // 깨어났을 때: 끊겨 있으면 바로 다시 잇고, 이어져 있으면 heartbeat로 확인한다
      probe() {
        if (stopped) return;
        if (!ws || ws.readyState > 1 || (!up && retryTimer)) { tries = 0; open(); return; }
        if (!up || probeTimer) return;
        beatRef = nextRef();
        send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: beatRef });
        probeTimer = t.later(() => { probeTimer = null; if (beatRef) lost(); }, timing.probe);
      },
      stop(last) {
        if (stopped) return;
        if (up) {
          (last || []).forEach((x) => this.push(x[0], x[1], x[2]));
          Object.keys(joinRefs).forEach((name) => {
            send({ topic: 'realtime:' + name, event: 'phx_leave', payload: {}, ref: nextRef(), join_ref: joinRefs[name] });
          });
        }
        stopped = true;
        teardown();
        t.clear();
      }
    };
  }

  // 손님이 가게에게 보내는 글. 웹소켓 대신 HTTP 브로드캐스트로 보내 -up 주제에 들어가지 않는다
  function restSender(cfg, t) {
    const aborts = new Set();
    let closed = false;
    return {
      send(name, event, payload) {
        if (closed) return Promise.resolve(false);
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        if (ctl) aborts.add(ctl);
        const stop = t.later(() => { if (ctl) ctl.abort(); }, timing.connect);
        const headers = { 'Content-Type': 'application/json', apikey: cfg.key };
        if (cfg.token) headers.Authorization = 'Bearer ' + cfg.token;
        const body = JSON.stringify({ messages: [{ topic: name, event, payload, private: false }] });
        let req;
        try {
          req = fetch(cfg.rest, { method: 'POST', headers, body, mode: 'cors', credentials: 'omit', cache: 'no-store', signal: ctl ? ctl.signal : undefined });
        } catch (e) {
          req = Promise.reject(e);
        }
        return req
          .then((res) => { const ok = res.ok; return res.text().then(() => ok, () => ok); }, () => false)
          .then((ok) => { t.cancel(stop); if (ctl) aborts.delete(ctl); return ok && !closed; });
      },
      close() { closed = true; aborts.forEach((c) => c.abort()); aborts.clear(); }
    };
  }

  // 가게(호스트). 상태를 보내고, 손님의 hello에 답하고, 손님 수를 센다
  function host(code, cb) {
    cb = isObj(cb) ? cb : {};
    const inert = { publish() {}, close() {} };
    const cfg = config();
    if (!available() || !cfg || !CODE_RE.test(code)) return inert;

    const t = clock();
    const hostId = randomFrom('ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', 12);
    const up = code + '-up', down = code + '-down';
    const people = new Map();   // 방문자 id -> { seen, q }
    let tokens = timing.budget, tokensAt = now();
    let latest = null, latestJson = '', seq = 0, lastSent = 0, need = false, closed = false, status = '';
    let flushTimer = null, lifeTimer = null;

    const setStatus = (s) => { if (s !== status && !closed) { status = s; call(cb.onStatus, s); } };

    // 메시지 예산: 초당 budget건씩 차오른다. 손님 글 하나는 2건(보냄과 받음),
    // 상태 한 번은 (사람 수 + 1)건이 세어지므로 그만큼 쓴다. 사람이 많을수록 저절로 드물게 보낸다
    function refill() {
      const at = now();
      tokens = Math.min(Math.max(people.size + 1, timing.budget), tokens + (at - tokensAt) * timing.budget / 1000);
      tokensAt = at;
    }
    function spend(n) {
      refill();
      tokens = Math.max(-2 * Math.max(people.size + 1, timing.budget), tokens - n);
    }
    // 0.4초보다 자주 보내지 않고, 예산이 모자라면 기다리되 5초보다 오래 미루지는 않는다
    function wait() {
      refill();
      const cost = people.size + 1;
      const since = now() - lastSent;
      const byBudget = tokens >= cost ? 0 : (cost - tokens) * 1000 / timing.budget;
      return Math.max(timing.publish - since, Math.min(byBudget, timing.maxPublish - since));
    }

    // 가장 새 상태를 기다린 끝에 한 번 보낸다
    function schedule() {
      if (closed || !need || !latest || flushTimer || !sock.ready()) return;
      flushTimer = t.later(flush, wait());
    }

    function flush() {
      flushTimer = null;
      if (closed || !need || !latest || !sock.ready()) return;
      if (sock.push(down, 'state', { h: hostId, n: ++seq, s: latest })) {
        spend(people.size + 1);
        need = false;
        lastSent = now();
        lifeTimer = t.cancel(lifeTimer);
        lifeTimer = t.later(() => { lifeTimer = null; need = true; schedule(); }, timing.life);
      }
    }

    function sweep() {
      const cut = now() - timing.away;
      let changed = false;
      people.forEach((rec, v) => { if (rec.seen < cut) { people.delete(v); changed = true; } });
      if (changed) call(cb.onPeople, people.size);
      t.later(sweep, timing.sweep);
    }

    function onMessage(name, event, p) {
      if (closed || name !== up || !UP_EVENTS.includes(event)) return;
      const tagged = keysAre(p, ['v', 's', 'q', 'e']);
      if (!(tagged || keysAre(p, ['v', 's', 'q'])) || !isVisitor(p.v) || !isShop(p.s) || !isSeq(p.q) || (tagged && !isEve(p.e))) return;
      spend(2);
      // 손님이 방을 나갔다. 사람 수에서 바로 빼고, 그 손님의 예약은 그대로 둔다
      if (event === 'bye') { if (people.delete(p.v)) call(cb.onPeople, people.size); return; }
      // 다른 저녁의 예약은 사람 수에만 넣고 예약으로는 넘기지 않는다
      const eve = latest && isSeq(latest.ev) ? latest.ev : null;
      const sameEve = eve === null || (tagged && p.e === eve);
      let rec = people.get(p.v);
      const isNew = !rec;
      if (isNew) {
        if (people.size >= MAX_PEOPLE) return;
        rec = { seen: 0, q: 0 };
        people.set(p.v, rec);
      }
      rec.seen = now();
      if (isNew) call(cb.onPeople, people.size);
      // 같은 예약이 두 번 와도 한 번만 넘긴다. 순번이 더 큰 것만 새 예약이다
      if (sameEve && p.q > rec.q) {
        rec.q = p.q;
        if (!(isNew && p.s === null)) call(cb.onPledge, p.v, p.s, p.e);
      }
      if (event === 'hello' || isNew) { need = true; schedule(); }
    }

    const sock = channelSocket(cfg, [up, down], {
      open() { setStatus('open'); need = true; schedule(); },
      lost() { flushTimer = t.cancel(flushTimer); setStatus('lost'); },
      message: onMessage
    });
    const unwatch = wakeWatch(() => sock.probe());

    setStatus('connecting');
    sock.start();
    t.later(sweep, timing.sweep);

    return {
      publish(packed) {
        if (closed || !isObj(packed)) return;
        let json;
        try { json = JSON.stringify(packed); } catch (e) { return; }
        if (!json || json.length > MAX_STATE) return;
        if (json !== latestJson) { latestJson = json; latest = JSON.parse(json); need = true; }
        schedule();
      },
      close() {
        if (closed) return;
        closed = true;
        unwatch();
        sock.stop([[down, 'bye', { h: hostId }]]);
        t.clear();
        people.clear();
      }
    };
  }

  // 손님. 가게의 상태를 듣고 자기 예약만 가게에게 보낸다
  function join(code, visitorId, cb) {
    cb = isObj(cb) ? cb : {};
    const inert = { pledge() {}, close() {} };
    const cfg = config();
    if (!available() || !cfg || !CODE_RE.test(code) || !isVisitor(visitorId)) return inert;

    const t = clock();
    const up = code + '-up', down = code + '-down';
    const rest = restSender(cfg, t);
    let mine = { s: null, q: 0, e: null };
    let hostH = '', hostN = 0, lastJson = '';
    const seen = new Set();     // 이 방에서 본 가게 화면들
    let connected = false, everLost = false, hostOk = false, gone = false, closed = false, everOpen = false, status = '';
    let answerTimer = null, awayTimer = null, lifeTimer = null, helloTimer = null, pledgeTimer = null;
    let helloTries = 0, pledgeTries = 0;

    function update() {
      if (closed) return;
      const s = !connected ? (everLost ? 'lost' : 'connecting') : hostOk ? 'open' : gone ? 'gone' : 'connecting';
      if (s !== status) { status = s; call(cb.onStatus, s); }
    }

    const backoff = (n) => Math.min(timing.backoffMax, timing.backoffMin * Math.pow(2, Math.min(n, 10)));
    const mineNow = () => ({ v: visitorId, s: mine.s, q: mine.q, e: mine.e });

    // hello가 가게에 닿아야 손님으로 세어진다. 보내기에 실패하면 쉬었다가 다시 보낸다
    function hello(delay) {
      helloTimer = t.cancel(helloTimer);
      helloTimer = t.later(() => {
        helloTimer = null;
        if (closed || !connected) return;
        rest.send(up, 'hello', mineNow()).then((ok) => {
          if (closed) return;
          if (ok) { helloTries = 0; return; }
          helloTries += 1;
          if (!helloTimer) hello(backoff(helloTries));
        });
      }, delay || 0);
    }

    function waitAnswer() {
      answerTimer = t.cancel(answerTimer);
      answerTimer = t.later(() => { answerTimer = null; if (!hostOk) { gone = true; update(); } }, timing.answer);
    }

    // 가게 소식이 오래 없으면 hello로 물어보고 8초 기다린다
    function watchHost() {
      awayTimer = t.cancel(awayTimer);
      awayTimer = t.later(() => {
        awayTimer = null;
        hostOk = false;
        update();
        hello(0);
        waitAnswer();
      }, timing.away);
    }

    // 같이 들어온 손님들의 신호가 한꺼번에 몰리지 않게 간격을 0.7~1배로 흩는다
    function lifeLoop() {
      lifeTimer = t.later(() => {
        lifeTimer = null;
        if (connected) {
          if (hostOk) rest.send(up, 'ping', mineNow());
          else hello(0);
        }
        lifeLoop();
      }, Math.round(timing.life * (0.7 + Math.random() * 0.3)));
    }

    // 예약은 가게에 닿을 때까지 다시 보낸다. 더 새 예약이 생기면 옛것은 그만 보낸다
    function sendPledge() {
      pledgeTimer = t.cancel(pledgeTimer);
      const q = mine.q;
      rest.send(up, 'pledge', mineNow()).then((ok) => {
        if (closed || q !== mine.q || ok) { if (ok) pledgeTries = 0; return; }
        pledgeTries += 1;
        pledgeTimer = t.later(() => { pledgeTimer = null; if (q === mine.q) sendPledge(); }, backoff(pledgeTries));
      });
    }

    function onState(p) {
      if (!keysAre(p, ['h', 'n', 's']) || typeof p.h !== 'string' || !HOST_RE.test(p.h) ||
          !Number.isSafeInteger(p.n) || p.n < 1 || !isObj(p.s)) return;
      if (p.h === hostH && p.n <= hostN) return;
      // 탭을 복제하면 같은 방을 여는 가게 화면이 둘이 된다. 나중에 열린 쪽만 따르고 먼저 것은 새 것이 떠난 뒤에만 듣는다
      if (p.h !== hostH && hostOk && (seen.has(p.h) || seen.size >= MAX_HOSTS)) return;
      let json;
      try { json = JSON.stringify(p.s); } catch (e) { return; }
      if (json.length > MAX_STATE) return;
      if (A.alley && typeof A.alley.unpack === 'function' && !A.alley.unpack(p.s)) return;
      // 가게 화면이 새로 열렸다(새로 고침 등). 가게가 손님 수를 바로 다시 셀 수 있게 흩어서 인사한다
      if (hostH && p.h !== hostH && connected) hello(Math.round(Math.random() * timing.recount));
      hostH = p.h; hostN = p.n;
      seen.add(p.h);
      hostOk = true; gone = false;
      answerTimer = t.cancel(answerTimer);
      watchHost();
      update();
      if (json !== lastJson) { lastJson = json; call(cb.onState, p.s); }
    }

    function onBye(p) {
      if (!keysAre(p, ['h']) || p.h !== hostH || !hostH) return;
      hostOk = false; gone = true;
      awayTimer = t.cancel(awayTimer);
      update();
    }

    const sock = channelSocket(cfg, [down], {
      open() {
        connected = true;
        // 처음은 바로, 다시 이었을 때는 여럿이 몰리지 않게 조금 흩어서 hello를 보낸다
        hello(everOpen ? Math.round(Math.random() * timing.spread) : 0);
        everOpen = true;
        if (!hostOk) waitAnswer();
        update();
      },
      lost() {
        connected = false; everLost = true;
        helloTimer = t.cancel(helloTimer);
        update();
      },
      message(name, event, p) {
        if (closed || name !== down) return;
        if (event === 'state') onState(p);
        else if (event === 'bye') onBye(p);
      }
    });
    const unwatch = wakeWatch((slept) => {
      sock.probe();
      if (connected && slept > timing.spread) hello(0);
    });

    update();
    sock.start();
    waitAnswer();
    lifeLoop();

    return {
      // eve: 이 예약이 속한 저녁 번호 (가게 상태의 ev). 주지 않으면 앞의 것을 쓴다
      pledge(shopId, eve) {
        if (closed || !isShop(shopId)) return;
        const e = eve === undefined ? mine.e : eve;
        if (!isEve(e)) return;
        if (shopId === mine.s && e === mine.e) return;
        // 순번은 시각으로 매겨 새로 고친 뒤에도 앞의 예약보다 커진다
        mine = { s: shopId, q: Math.max(mine.q + 1, Date.now()), e };
        pledgeTries = 0;
        sendPledge();
      },
      // 가게가 가진 이 손님의 예약에 맞춘다. 보내지 않고, 다시 보내던 예약도 멈춘다 (순번은 그대로)
      align(shopId, eve) {
        if (closed || !isShop(shopId)) return;
        const e = eve === undefined ? mine.e : eve;
        if (!isEve(e)) return;
        pledgeTimer = t.cancel(pledgeTimer);
        mine = { s: shopId, q: mine.q + (shopId === mine.s ? 0 : 1), e };
      },
      close() {
        if (closed) return;
        // 가게가 사람 수를 45초 기다리지 않고 바로 줄이도록 떠난다고 알린다. 닫는 rest와 따로 보내 끊기지 않게 한다
        if (connected) restSender(cfg, clock()).send(up, 'bye', mineNow());
        closed = true;
        unwatch();
        rest.close();
        sock.stop();
        t.clear();
      }
    };
  }

  A.room = { available, publicBase, newCode, link, parse, host, join, timing };
  if (typeof module !== 'undefined') module.exports = A.room;
})(globalThis.Alley = globalThis.Alley || {});
