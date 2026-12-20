// 우리가 직접 그리는 성수 지도. 길과 건물은 캔버스에 그리고, 핀은 진짜 단추로 그 위에 놓는다.
// 지도 자료: © OpenStreetMap contributors (data/map/seongsu.js). 바깥 지도 서버는 부르지 않는다.
// 좌표는 지도의 원점에서 잰 m(x 동쪽, y 남쪽). 카메라는 {x, y, s}이고 s는 1m의 px이다.
(function (A) {
  // 단계마다의 바탕색(DESIGN_SPEC 6의 표). 3D가 없을 때 그리는 평면 지도도 같은 색을 쓴다
  const SKY = {
    day16: { ground: '#E6E0D5', road: '#F4F0E8', roof: '#FAF7F1', wall: '#D8CFC1', night: 0 },
    gold17: { ground: '#DDD1BF', road: '#EDE3D3', roof: '#F6EEDF', wall: '#CBB99F', night: 0 },
    night: { ground: '#16181C', road: '#22252B', roof: '#2A2D33', wall: '#1B1D22', night: 1 },
    morning: { ground: '#E3E7EB', road: '#F1F4F7', roof: '#FAFBFC', wall: '#D3DAE2', night: 0 }
  };
  const PHASE = { intro: 'day16', condition: 'day16', pledge: 'gold17', result: 'night', report: 'morning' };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const css = (c, a) => (a === undefined ? 'rgb(' + c.map(Math.round).join(',') + ')' : 'rgba(' + c.map(Math.round).join(',') + ',' + a + ')');
  const shade = (h, k, to) => css(hex(h).map((v, i) => v + ((to ? hex(to)[i] : 0) - v) * k));
  // 평면 지도의 색: 공원과 물은 바닥에 아주 조금 색을 섞는다
  function colours(name) {
    const s = SKY[name] || SKY.day16;
    const g = hex(s.ground);
    return {
      name, night: s.night, ground: s.ground, road: s.road, roof: s.roof, wall: s.wall,
      walk: shade(s.ground, 0.4, s.road), lane: shade(s.ground, 0.7, s.road),
      green: css(g.map((v, i) => v * [0.95, 0.98, 0.92][i])), water: css(g.map((v, i) => v * [0.9, 0.95, 0.99][i])),
      rail: s.night ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.14)',
      text: s.night ? '#A7A9AE' : '#6E6E73', ring: s.night ? 'rgba(243,242,238,.55)' : 'rgba(29,29,31,.55)'
    };
  }
  // 역 표시: 노선 색의 둥근 배지와 흰 표시(2호선은 숫자 2, 수인분당선은 숫자 없이 흰 고리). 흰 2px 테두리라 낮과 밤의 지도 모두에서 읽힌다
  const LINES = Object.freeze({
    '성수역': Object.freeze({ colour: '#00A84D', mark: '2' }),
    '뚝섬역': Object.freeze({ colour: '#00A84D', mark: '2' }),
    '서울숲역': Object.freeze({ colour: '#F5A200', mark: '' })
  });
  const lineOf = (name) => (Object.prototype.hasOwnProperty.call(LINES, name) ? LINES[name] : null);
  // 캔버스에 배지 하나. r은 노선 색 원의 반지름(흰 테두리 2px는 바깥에 더한다)
  function stationBadge(c2d, x, y, line, r) {
    c2d.save();
    c2d.shadowColor = 'rgba(0,0,0,.18)';
    c2d.shadowBlur = 3;
    c2d.shadowOffsetY = 1;
    c2d.fillStyle = '#FFFFFF';
    c2d.beginPath(); c2d.arc(x, y, r + 2, 0, Math.PI * 2); c2d.fill();
    c2d.restore();
    c2d.save();
    c2d.fillStyle = line.colour;
    c2d.beginPath(); c2d.arc(x, y, r, 0, Math.PI * 2); c2d.fill();
    c2d.fillStyle = '#FFFFFF';
    c2d.strokeStyle = '#FFFFFF';
    if (line.mark) {
      c2d.textAlign = 'center';
      c2d.textBaseline = 'middle';
      c2d.font = '700 ' + Math.round(r * 1.3) + 'px ' + FONT;
      c2d.fillText(line.mark, x, y + r * 0.07);
    } else {
      c2d.lineWidth = Math.max(1.6, r * 0.2);
      c2d.beginPath(); c2d.arc(x, y, r * 0.42, 0, Math.PI * 2); c2d.stroke();
    }
    c2d.restore();
  }
  // 지도의 이름과 출처는 앱의 글꼴로 쓴다(글꼴 파일에 지도 자료의 글자가 모두 들어 있다)
  const WIDTH = { 1: 18, 2: 13, 3: 8, 4: 5 };
  const FONT = '"Alley Sans", "Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
  // ?map=2d, ?map=3d: 시험할 때 둘 중 하나로 정한다
  function wanted() {
    try { const v = new URLSearchParams(window.location.search).get('map'); return v === '2d' || v === '3d' ? v : ''; } catch (e) { return ''; }
  }
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const mark = (name) => { try { if (!performance.getEntriesByName(name, 'mark').length) performance.mark(name); } catch (e) { /* 재기만 한다 */ } };

  // ---------- 이름표의 자리 (브라우저 없이 시험할 수 있는 순수 함수) ----------
  // 판은 늘 가게 자리의 위에 서고, 가는 기둥이 판에서 가게 문 앞의 땅 점까지 내려간다.
  // 기둥의 길이(짧게, 길게)와 판이 기둥의 어느 쪽에 붙는지(가운데, 오른쪽으로, 왼쪽으로) 여섯 가지 중에서 고른다.
  // 지킬 것: 판끼리, 판과 남의 기둥과 땅 점, 판과 지도 단추와 알약은 겹치지 않는다. 판은 지도의 가장자리와 아래 판 안에 다 들어온다.
  // 그럴 자리가 없으면 그 가게는 땅 점만 남긴다. 먼저 보여 줄 것(must, 그다음 rank가 작은 것)부터 놓는다
  const SIDE_NAMES = ['up', 'up-r', 'up-l', 'tall', 'tall-r', 'tall-l'];
  const GAP = 2;
  const DOT = 4;
  // side 쪽으로 세운 판과 기둥의 네모(px). it: { x, y, w, h }, env: { post: { short, tall }, tail, foot }
  function geometry(side, it, env) {
    const post = side.indexOf('tall') === 0 ? env.post.tall : env.post.short;
    const by = it.y - env.foot - post;
    const end = side.slice(-2);
    const lx = end === '-r' ? it.x - env.tail : end === '-l' ? it.x + env.tail - it.w : it.x - it.w / 2;
    return { box: { x0: lx, y0: by - it.h, x1: lx + it.w, y1: by }, stem: { x0: it.x - 1, y0: by, x1: it.x + 1, y1: it.y - env.foot } };
  }
  const hits = (a, b, g) => a.x0 < b.x1 + g && b.x0 < a.x1 + g && a.y0 < b.y1 + g && b.y0 < a.y1 + g;
  const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  // items: [{ id, x, y, w, h, rank, must, prev }] (w나 h가 0이면 땅 점만)
  // env: { W, H, bottom, blocks: [{ x0, y0, x1, y1, soft, w, plate }], post, tail, foot } (w: 덮는 넓이 1px²마다의 값, 없으면 0.5. plate: 판만 피하고 기둥은 지나간다)
  // 돌려주는 값: Map id -> { dot: true } 또는 { side, box, stem }
  function layout(items, env) {
    const bottom = env.bottom === undefined ? env.H : Math.min(env.H, env.bottom);
    const hard = (env.blocks || []).filter((b) => !b.soft);
    const soft = (env.blocks || []).filter((b) => b.soft);
    const seen = (it) => it.x >= 0 && it.x <= env.W && it.y >= 0 && it.y <= bottom;
    const feet = items.filter(seen).map((it) => ({ it, box: { x0: it.x - DOT, y0: it.y - DOT, x1: it.x + DOT, y1: it.y + DOT } }));
    const plates = items.filter((it) => it.w > 0 && it.h > 0 && seen(it));
    const byRank = (p, q) => (q.must ? 1 : 0) - (p.must ? 1 : 0) || p.rank - q.rank || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0);
    const first = plates.filter((it) => it.must).sort(byRank);
    const rest = plates.filter((it) => !it.must).sort(byRank);
    const rank = first.concat(rest);
    const orders = [rank, first.concat(rest.slice().sort((p, q) => p.y - q.y)), first.concat(rest.slice().sort((p, q) => q.y - p.y)),
      first.concat(rest.slice().sort((p, q) => p.x - q.x)), first.concat(rest.slice().sort((p, q) => q.x - p.x)), first.slice().reverse().concat(rest)];
    function run(order) {
      const out = new Map();
      const placed = [];
      let cost = 0;
      let value = 0;
      order.forEach((it) => {
        let best = null;
        // 반드시 보일 판(문 연 가게, 내 예약, 첫 가게)은 자리가 없으면 남의 땅 점을 덮는 것까지는 허락한다. 판끼리는 끝까지 겹치지 않는다
        const tries = it.must ? [false, true] : [false];
        tries.forEach((loose) => {
          if (best) return;
          SIDE_NAMES.forEach((side, n) => {
            const g = geometry(side, it, env);
            const b = g.box;
            if (b.x0 < GAP || b.y0 < GAP || b.x1 > env.W - GAP || b.y1 > bottom - GAP) return;
            if (hard.some((k) => hits(b, k, GAP) || (!k.plate && hits(g.stem, k, 0)))) return;
            if (placed.some((p) => hits(b, p.box, GAP) || hits(b, p.stem, GAP) || hits(g.stem, p.box, GAP))) return;
            const covered = feet.filter((f) => f.it !== it && hits(b, f.box, 0)).length;
            if (covered && !loose) return;
            let c = n * 10 + (it.prev === side ? -100 : 0) + covered * 200;
            soft.forEach((k) => { c += overlap(b, k) * (k.w || 0.5); });
            if (!best || c < best.c) best = { side, box: b, stem: g.stem, c };
          });
        });
        if (!best) return;
        out.set(it.id, { side: best.side, box: best.box, stem: best.stem });
        placed.push(best);
        cost += best.c;
        // 놓인 판이 많을수록, 반드시 보일 것과 먼저 보일 것이 놓일수록 좋다
        // 맨 앞의 가게 하나는 다른 판 하나보다 값지다(1200 > 1000). 판 둘은 그보다 값지다
        // 이미 판으로 서 있던 가게가 판을 지키는 것도 값지다(판 하나를 더 얻으려고 있던 판을 점으로 접으면 깜빡여 보인다)
        // 꼭 보일 것 중 맨 앞(내 예약, 첫 가게)은 다른 꼭 보일 판 하나보다도 값지다: 휴대폰에서 내 예약이 판을 지킨다(DESIGN_SPEC 5.3)
        const at = rank.indexOf(it);
        value += (it.must ? 1e6 : 0) + 1e3 + (at === 0 && it.must ? 1.5e6 : 1200 / (1 + at)) + (it.prev && !it.dot ? 1500 : 0);
      });
      items.forEach((it) => { if (!out.has(it.id)) out.set(it.id, { dot: true }); });
      return { out, value: value - Math.min(cost, 400) * 0.1 };
    }
    let best = null;
    orders.forEach((order) => { const r = run(order); if (!best || r.value > best.value + 0.01) best = r; });
    return best.out;
  }
  // 지금 서 있는 판들(it.prev 쪽, it.dot이 아닌 것)이 그대로 둬도 규칙을 지키는지: 지도 안, 단추를 피함, 판끼리와 남의 기둥을 피함.
  // 글자만 바뀌는 동안에는 이것이 참인 한 이름표를 옮기지 않는다
  function holds(items, env) {
    const bottom = env.bottom === undefined ? env.H : Math.min(env.H, env.bottom);
    const hard = (env.blocks || []).filter((b) => !b.soft);
    const placed = [];
    return items.every((it) => {
      if (!(it.w > 0 && it.h > 0) || it.dot) return true;
      if (!it.prev || it.x < 0 || it.x > env.W || it.y < 0 || it.y > bottom) return false;
      const g = geometry(it.prev, it, env);
      const b = g.box;
      if (b.x0 < GAP || b.y0 < GAP || b.x1 > env.W - GAP || b.y1 > bottom - GAP) return false;
      if (hard.some((k) => hits(b, k, GAP) || (!k.plate && hits(g.stem, k, 0)))) return false;
      if (placed.some((p) => hits(b, p.box, GAP) || hits(b, p.stem, GAP) || hits(g.stem, p.box, GAP))) return false;
      placed.push(g);
      return true;
    });
  }
  // ---------- 범위를 화면 밖으로 당길 때 (브라우저 없이 시험할 수 있는 순수 함수) ----------
  // 범위의 가장자리를 가려지지 않은 자리(V) 밖으로 당기면 지도가 가운데를 두고 저절로 작아진다. 그 빠르기(1초에 줄이는 배율의 로그).
  // d: 가운데에서 손까지(px), f: 가운데를 둘러 V에 들어가는 가장 큰 원의 반지름에서 맞출 때의 여백 18px을 뺀 것,
  // e: 손에서 V의 가장 가까운 변까지(px, 변 위나 밖이면 0 이하), from: 누른 자리의 d.
  // f 안에서는 0이다. 누른 채 가만히 있거나 안으로 당기면 시작하지 않는다: f와 누른 자리 가운데 먼 쪽에서 6px 넘게 밖으로 당겨야 한다.
  // 한번 시작하면 부르는 쪽이 from을 0으로 넘겨 그 뒤로는 f에서 잰다.
  // 멀리 당길수록 빠르고, 손이 V의 변에서 8px 안이거나 밖이면 가장 빠르다
  const PULL = Object.freeze({ top: 1.1, dead: 6, reach: 0.35, near: 40, ramp: 32 });
  function pullSpeed(d, f, e, from) {
    if (!(f > 0) || !(d > Math.max(f, from || 0) + PULL.dead)) return 0;
    return PULL.top * Math.max(clamp((d - f - PULL.dead) / (PULL.reach * f), 0, 1), clamp((PULL.near - e) / PULL.ramp, 0, 1));
  }

  // 이름표 판과 땅 점이 있는 자리에는 길 이름을 쓰지 않는다(이름표가 이긴다). boxes: [{x0,y0,x1,y1}]
  function labelFree(box, boxes, pad) { return !boxes.some((b) => hits(box, b, pad || 0)); }

  // 점 목록 [x,y,x,y,...] 하나를 길로 잇는다
  function trace(path, p, close) {
    for (let i = 0; i + 1 < p.length; i += 2) { if (i) path.lineTo(p[i], p[i + 1]); else path.moveTo(p[i], p[i + 1]); }
    if (close) path.closePath();
  }
  const polys = (list, close) => { const path = new Path2D(); (list || []).forEach((p) => trace(path, p, close)); return path; };

  // 자료 한 장을 그릴 준비. 길은 굵기별로 한 묶음이다
  function prepare(data) {
    const roads = {};
    [1, 2, 3, 4].forEach((k) => { roads[k] = polys((data.roads || []).filter((r) => r.k === k).map((r) => r.p), false); });
    const edge = new Path2D();
    const b = A.place.bounds(data);
    edge.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    return { edge, roads, dong: polys(data.dong, true), bld: A.city.prepare(data.bld, data.st), water: polys(data.water, true), green: polys(data.green, true), rail: polys(data.rail, false),
      names: names(data.roads || []), st: data.st || [] };
  }
  // 길 이름은 이름마다 가장 긴 곧은 구간 몇 곳에 쓴다
  function names(roads) {
    const by = new Map();
    roads.forEach((r) => {
      if (!r.n) return;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const [x, y, u, v] = r.p.slice(i, i + 4);
        const len = Math.hypot(u - x, v - y);
        if (len < 40) continue;
        const list = by.get(r.n) || [];
        list.push({ n: r.n, k: r.k, x: (x + u) / 2, y: (y + v) / 2, a: Math.atan2(v - y, u - x), len });
        by.set(r.n, list);
      }
    });
    const out = [];
    by.forEach((list) => {
      const kept = [];
      list.sort((a, b) => b.len - a.len).forEach((s) => { if (kept.length < 4 && kept.every((q) => Math.hypot(q.x - s.x, q.y - s.y) > 320)) kept.push(s); });
      out.push(...kept);
    });
    return out.sort((a, b) => a.k - b.k || b.len - a.len);
  }

  // host: 지도 자리. on: { center(x, y), moved(), radius(m), radiusEnd() }
  // 끌면 지도만 움직인다. 범위 원은 빈 자리를 누르면 옮겨지고 가장자리를 끌면 커진다
  // 그림은 두 겹이다: 3D 모형(js/scene3d.js)이 바닥과 건물과 빛을 그리고, 그 위의 투명한 캔버스에 범위 원과 이름을 쓴다.
  // 3D를 쓸 수 없으면(WebGL2가 없거나, 소프트웨어 그래픽이거나, 너무 느리거나, 그림판을 잃으면) 같은 색의 평면 지도를 그린다
  function mount(host, on) {
    const canvas = document.createElement('canvas');
    canvas.className = 'map-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    const pins = document.createElement('div');
    pins.className = 'map-pins';
    host.append(canvas, pins);
    const ctx = canvas.getContext('2d');
    // 평면 지도의 바탕(길, 건물)은 따로 한 번 그려 두고, 끄는 동안에는 그 그림을 옮긴다
    const base = document.createElement('canvas');
    const btx = base.getContext('2d', { alpha: false });
    // 빛이 바뀌기 전의 바탕. 새 바탕이 이 위로 서서히 나타난다
    const old = document.createElement('canvas');
    const otx = old.getContext('2d', { alpha: false });
    let turn = 0;           // 빛이 바뀌기 시작한 때. 0이면 바뀌는 중이 아니다
    let W = 0;
    let H = 0;
    let dpr = 1;
    let pad = { top: 0, right: 0, bottom: 0, left: 0 };
    let data = null;
    let cam = { x: 0, y: 0, s: 1 };
    let limits = { lo: 0.1, hi: 5, box: null };
    let ring = null;        // 범위 원 { x, y, r, edit, label, max }. edit이면 눌러서 옮기고 가장자리를 끌어서 바꿀 수 있다. max는 가장 큰 범위(m)
    let blocks = [];        // 이름표가 피할 자리(px): 지도 단추, 알약
    let glow = [];          // 문 연 가게 자리 [{x, y}]
    let route = null;       // 가게까지의 선 (js/way.js)
    let shot = null;        // 바탕을 그린 때의 카메라와 크기
    let raf = 0;
    let fly = null;
    let reduced = false;
    let holding = false;
    let sky = colours('day16');
    const force = wanted();
    let three = null;       // 3D 모형. null이면 평면 지도
    let flat = force === '2d' ? 'flag' : '';   // 평면 지도를 그리는 까닭
    const els = new Map();
    const plate = document.createElement('span');
    plate.className = 'map-ring-plate';
    plate.hidden = true;
    pins.append(plate);
    host.dataset.map = flat ? '2d' : 'starting';
    host.style.backgroundColor = sky.ground;
    mark('map:mount');

    const centre = () => ({ x: pad.left + (W - pad.left - pad.right) / 2, y: pad.top + (H - pad.top - pad.bottom) / 2 });
    const toPx = (x, y) => { const c = centre(); return [(x - cam.x) * cam.s + c.x, (y - cam.y) * cam.s + c.y]; };
    const toMap = (px, py) => { const c = centre(); return [(px - c.x) / cam.s + cam.x, (py - c.y) / cam.s + cam.y]; };

    function ask() { if (!raf) raf = requestAnimationFrame(frame); }
    function size() {
      const r = host.getBoundingClientRect();
      // 바탕 그림이 1600만 칸을 넘으면 사파리가 그리지 못하므로 아주 큰 화면에서는 덜 촘촘하게 그린다
      const most = Math.sqrt(16e6 / Math.max(1, r.width * r.height)) / (1 + ROOM * 2);
      const d = Math.min(2, window.devicePixelRatio || 1, most);
      if (Math.round(r.width) === W && Math.round(r.height) === H && d === dpr) return;
      W = Math.round(r.width);
      H = Math.round(r.height);
      dpr = d;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      shot = null;
      ask();
    }
    // 3D 모형을 세운다. 안 되면 평면 지도로 남는다
    function build() {
      if (three || flat || !data || !A.scene3d) { if (!A.scene3d && !flat) flat = 'no-scene'; host.dataset.map = flat ? '2d' : host.dataset.map; return; }
      try {
        three = A.scene3d.create(host, data.raw, { flag: force, allowSlow: force === '3d', onFail: drop });
      } catch (e) { three = null; flat = 'error'; host.dataset.err = String(e && e.message); }
      if (three) {
        three.reduce(reduced);
        three.step(sky.name, 0);
        three.lamps(glow);
        host.dataset.map = '3d';
        // 먼저 그린 평면 그림이 3D 위에서 200ms 동안 사라진다(움직임을 줄이면 바로 바뀐다)
        fade = shot && !reduced ? -1 : 0;
      } else { if (!flat) flat = 'error'; host.dataset.map = '2d'; host.dataset.why = flat; shot = null; }
    }
    // 처음: 평면 그림을 먼저 한 장 보이고, 그 그림이 화면에 나간 뒤에 3D를 세운다(세우는 동안 화면이 멈추므로)
    let boot = 0;           // 0 아직, 1 평면을 먼저 보이고 3D를 기다린다, 2 끝
    let fade = 0;           // -1 3D의 첫 장을 기다린다, 그 밖의 양수는 평면 그림이 사라지기 시작한 때
    const FADE = 200;
    function later() {
      requestAnimationFrame(() => setTimeout(() => {
        boot = 2;
        if (!three && !flat) build();
        ask();
      }, 0));
    }
    function drop(why) {
      if (!flat) flat = why || 'error';
      if (three) { const t = three; three = null; t.dispose(); }
      host.dataset.map = '2d';
      host.dataset.why = flat;
      shot = null;
      ask();
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });

    // ---------- 평면 지도의 바탕 ----------
    const ROOM = 0.22;
    const SOFT = 1200;      // 빛이 바뀌는 시간(ms). css의 --t-light와 같다
    function drawBase() {
      const mw = W * (1 + ROOM * 2);
      const mh = H * (1 + ROOM * 2);
      const w = Math.round(mw * dpr);
      const h = Math.round(mh * dpr);
      if (base.width !== w || base.height !== h) { base.width = w; base.height = h; }
      const c = centre();
      const ox = c.x + W * ROOM;
      const oy = c.y + H * ROOM;
      btx.setTransform(1, 0, 0, 1, 0, 0);
      btx.fillStyle = sky.ground;
      btx.fillRect(0, 0, w, h);
      btx.setTransform(cam.s * dpr, 0, 0, cam.s * dpr, (ox - cam.x * cam.s) * dpr, (oy - cam.y * cam.s) * dpr);
      btx.lineCap = 'round';
      btx.lineJoin = 'round';
      const px = 1 / cam.s;
      btx.save();
      btx.clip(data.edge);
      btx.fillStyle = sky.green;
      btx.fill(data.green);
      btx.fillStyle = sky.water;
      btx.fill(data.water, 'evenodd');
      // 보도를 먼저 넓게 깔고 그 위에 차도를 놓는다. 길은 바닥보다 조금 밝다
      [3, 2, 1].forEach((k) => { btx.strokeStyle = sky.walk; btx.lineWidth = roadWidth(k, px) + (k < 3 ? 6 : 3); btx.stroke(data.roads[k]); });
      [4, 3, 2, 1].forEach((k) => { btx.strokeStyle = k === 4 ? sky.lane : sky.road; btx.lineWidth = roadWidth(k, px); btx.stroke(data.roads[k]); });
      const v = { x0: cam.x - ox / cam.s, y0: cam.y - oy / cam.s, x1: cam.x + (mw - ox) / cam.s, y1: cam.y + (mh - oy) / cam.s };
      A.city.draw(btx, data.bld, v, cam.s, glow, sky);
      btx.strokeStyle = sky.rail;
      btx.lineWidth = 3 * px;
      btx.stroke(data.rail);
      btx.restore();
      shot = { x: cam.x, y: cam.y, s: cam.s, ox, oy, w: mw, h: mh };
    }
    const roadWidth = (k, px) => Math.max(WIDTH[k] * 0.8, (k < 3 ? 2.4 : 1.2) * px);
    // 길 이름과 역 이름. 서로 겹치면 뒤의 것을 쓰지 않는다. 바탕색의 테두리를 둘러 건물 위에서도 읽힌다
    function words(c2d) {
      const boxes = [];
      // 이름표가 이긴다: 판, 기둥, 땅 점의 자리와 그 둘레에는 길 이름과 역 이름을 쓰지 않는다
      const tags = taken();
      const shown = [];
      const free = (x, y, w, h, ink) => {
        if (x - w < 0 || y - h < 0 || x + w > W || y + h > H || boxes.some((b) => Math.abs(b.x - x) < b.w + w && Math.abs(b.y - y) < b.h + h)) return false;
        if (ink && !labelFree(ink, tags, 3)) return false;
        boxes.push({ x, y, w, h });
        if (ink) shown.push(ink);
        return true;
      };
      host.mapLabels = shown;
      c2d.textAlign = 'center';
      c2d.textBaseline = 'middle';
      c2d.lineJoin = 'round';
      c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 발표장의 큰 화면에서는 이름표(1.5배)와 같은 크기로 쓴다
      const big = W >= 1700 || (window.innerWidth >= 1700 && window.innerHeight >= 880) ? 1.5 : 1;
      c2d.font = '600 ' + Math.round(13 * big) + 'px ' + FONT;
      const dots = [...els.values()].filter((e) => !e.off).map((e) => { const [x, y] = toPx(e.x, e.y); return { x, y }; });
      const mark = ring ? toPx(ring.x, ring.y) : null;
      // 그림만 두는 낮은 띠 지도에서는 역 이름을 쓰지 않는다
      // 역은 노선 배지와 그 옆의 이름. 범위의 가운데가 역이면 배지는 가운데 표시(js/mapview.js)가 들고, 여기서는 이름만 쓴다
      if (![...els.values()].some((e) => e.icon)) data.st.forEach((s) => {
        const [x, y] = toPx(s.x, s.y);
        const line = lineOf(s.n);
        const R = Math.round(8 * big) + 2;
        const atMark = !!mark && Math.hypot(mark[0] - x, mark[1] - y) <= 3;
        const w = c2d.measureText(s.n).width;
        const near = (x0, y0, x1, y1) => (mark && !atMark && mark[0] > x0 - 8 && mark[0] < x1 + 8 && mark[1] > y0 - 8 && mark[1] < y1 + 8) ||
          dots.some((q) => q.x > x0 - 8 && q.x < x1 + 8 && q.y > y0 - 10 && q.y < y1 + 10);
        const draw = (side) => {
          const tx = x + side * (R + 5);
          const x0 = side > 0 ? x - R : tx - w;
          const x1 = side > 0 ? tx + w : x + R;
          if (near(x0, y - R, x1, y + R)) return false;
          if (!free((x0 + x1) / 2, y, (x1 - x0) / 2 + 6, R + 4, { x0: x0 - 2, y0: y - R, x1: x1 + 2, y1: y + R, n: s.n })) return false;
          if (line && !atMark) stationBadge(c2d, x, y, line, R - 2);
          c2d.textAlign = side > 0 ? 'left' : 'right';
          c2d.fillStyle = sky.text;
          c2d.strokeStyle = sky.ground;
          c2d.lineWidth = 4;
          c2d.strokeText(s.n, tx, y);
          c2d.fillText(s.n, tx, y);
          c2d.textAlign = 'center';
          return true;
        };
        if (draw(1) || draw(-1)) return;
        // 이름 쓸 자리가 없으면 배지만(가게 땅 점과 겹치지 않을 때)
        if (line && !atMark && !near(x - R, y - R, x + R, y + R) && free(x, y, R + 2, R + 2, null)) stationBadge(c2d, x, y, line, R - 2);
      });
      if (cam.s < 0.55) return;
      c2d.font = '500 ' + Math.round(12 * big) + 'px ' + FONT;
      data.names.forEach((n) => {
        const [x, y] = toPx(n.x, n.y);
        if (x < -100 || y < -100 || x > W + 100 || y > H + 100) return;
        const w = c2d.measureText(n.n).width;
        if (n.len * cam.s < w * 0.75 || (n.k > 2 && cam.s < 0.9)) return;
        let a = n.a;
        if (a > Math.PI / 2) a -= Math.PI;
        if (a < -Math.PI / 2) a += Math.PI;
        const bw = (Math.abs(Math.cos(a)) * w) / 2 + 10;
        const bh = (Math.abs(Math.sin(a)) * w) / 2 + 10;
        const iw = (Math.abs(Math.cos(a)) * w) / 2 + Math.abs(Math.sin(a)) * 7 * big;
        const ih = (Math.abs(Math.sin(a)) * w) / 2 + Math.abs(Math.cos(a)) * 7 * big;
        if (!free(x, y, bw, bh, { x0: x - iw, y0: y - ih, x1: x + iw, y1: y + ih, n: n.n })) return;
        c2d.save();
        c2d.translate(x, y);
        c2d.rotate(a);
        c2d.strokeStyle = sky.ground;
        c2d.lineWidth = 3;
        c2d.strokeText(n.n, 0, 0);
        c2d.fillStyle = sky.text;
        c2d.fillText(n.n, 0, 0);
        c2d.restore();
      });
    }

    // ---------- 한 장면 ----------
    function frame(now) {
      raf = 0;
      if (!W || !H || document.hidden) return;
      if (pull && edging && holding && ring) tug(now);
      if (fly) {
        const t = clamp((now - fly.t0) / fly.ms, 0, 1);
        const e = ease(t);
        cam = { x: fly.from.x + (fly.to.x - fly.from.x) * e, y: fly.from.y + (fly.to.y - fly.from.y) * e, s: fly.from.s * Math.pow(fly.to.s / fly.from.s, e) };
        if (t >= 1) { cam = fly.to; fly = null; } else ask();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (!data) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
      // 처음 한 장은 평면 지도로 바로 그리고, 3D는 그 뒤에 세운다
      if (!three && !flat && !boot) { boot = 1; later(); }
      const c = centre();
      if (three) {
        // 3D가 바닥과 건물을 그리고, 위의 캔버스는 비운 뒤 원과 이름만 쓴다
        const busy = three.draw(cam, c, W, H);
        if (!three) { ask(); return; }
        mark('map:3d');
        if (busy) ask(); else if (!fly && !holding) three.rest();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (fade === -1) fade = performance.now();
        const t = fade > 0 && shot ? clamp((performance.now() - fade) / FADE, 0, 1) : 1;
        if (t < 1) { flatLayer(c, now, 1 - t, false); ask(); } else { if (fade) { fade = 0; shot = null; } mark('map:3d-shown'); }
      } else {
        flatLayer(c, now, 1, true);
        mark('map:flat');
      }
      if ((route || (A.way && A.way.hasOverlay && A.way.hasOverlay())) && A.way && A.way.paint) A.way.paint(ctx, toPx, dpr, route, !!sky.night);
      place();
      words(ctx);
      over();
    }
    // 평면 지도를 alpha만큼 그린다. fresh이면 바탕이 모자랄 때 다시 그린다
    function flatLayer(c, now, alpha, fresh) {
      const k = shot ? cam.s / shot.s : 0;
      const x0 = shot ? c.x + (shot.x - cam.x) * cam.s - shot.ox * k : 0;
      const y0 = shot ? c.y + (shot.y - cam.y) * cam.s - shot.oy * k : 0;
      const covers = shot && x0 <= 0 && y0 <= 0 && x0 + shot.w * k >= W && y0 + shot.h * k >= H;
      const still = !fly && !holding;
      // 움직이는 동안에는 그려 둔 바탕을 옮긴다. 멈췄거나 바탕이 모자라거나 크기가 많이 달라졌을 때만 다시 그린다.
      // 범위를 당겨 지도가 저절로 작아지는 동안에는 바탕이 모자라면 바로 다시 그린다(가장자리가 비지 않게)
      if (fresh && (!shot || (still && (k !== 1 || !covers)) || (!covers && (k >= 1 || (pull && pull.v > 0))) || k > 1.9 || k < 0.55)) {
        drawBase();
        paint(1, c.x - shot.ox, c.y - shot.oy, now, alpha);
      } else if (shot) paint(k, x0, y0, now, alpha);
    }
    function paint(k, x, y, now, alpha) {
      const a = alpha === undefined ? 1 : alpha;
      ctx.globalAlpha = a;
      ctx.fillStyle = sky.ground;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const put = (img) => ctx.drawImage(img, x * dpr, y * dpr, shot.w * k * dpr, shot.h * k * dpr);
      const t = turn ? clamp((now - turn) / SOFT, 0, 1) : 1;
      if (t < 1) { put(old); ctx.globalAlpha = a * ease(t); ask(); } else turn = 0;
      put(base);
      ctx.globalAlpha = 1;
    }
    // 빛이 바뀔 때 평면 지도는 지금 그림을 남겨 두고 새 그림이 그 위로 서서히 나타난다
    function keepOld() {
      if (!shot || reduced || fly || !data || three) { shot = null; return; }
      if (old.width !== base.width || old.height !== base.height) { old.width = base.width; old.height = base.height; }
      const t = turn ? ease(clamp((performance.now() - turn) / SOFT, 0, 1)) : 1;
      if (t < 1) { otx.globalAlpha = t; otx.drawImage(base, 0, 0); otx.globalAlpha = 1; } else otx.drawImage(base, 0, 0);
      const now = cam;
      cam = { x: shot.x, y: shot.y, s: shot.s };
      drawBase();
      cam = now;
      turn = performance.now();
    }
    // 범위 원: 실선 하나. 안쪽을 채우거나 바깥을 어둡게 하지 않는다. 고칠 수 있을 때만 왼쪽에 손잡이
    function over() {
      if (!ring) { host.mapRing = null; if (!plate.hidden) plate.hidden = true; return; }
      const [px, py] = toPx(ring.x, ring.y);
      const r = shown() * cam.s;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.strokeStyle = sky.ring;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.stroke();
      if (ring.edit) {
        const hx = px - r;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = 'rgba(0,0,0,.20)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(hx, py, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 양쪽 화살표
        ctx.strokeStyle = '#1D1D1F';
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(hx - 5.5, py); ctx.lineTo(hx + 5.5, py);
        ctx.moveTo(hx - 3, py - 2.5); ctx.lineTo(hx - 5.5, py); ctx.lineTo(hx - 3, py + 2.5);
        ctx.moveTo(hx + 3, py - 2.5); ctx.lineTo(hx + 5.5, py); ctx.lineTo(hx + 3, py + 2.5);
        ctx.stroke();
      }
      // 넓은 화면: 원의 위쪽에 범위와 걷는 시간
      const show = !!ring.label && py - r > 24;
      if (show) {
        if (plate.textContent !== ring.label) plate.textContent = ring.label;
        const t = 'translate(' + px.toFixed(1) + 'px,' + (py - r).toFixed(1) + 'px) translate(-50%,-50%)';
        if (plate.style.transform !== t) plate.style.transform = t;
      }
      if (plate.hidden === show) plate.hidden = !show;
      // 시험 도구가 읽는다(범위 원과 손잡이의 자리, px)
      host.mapRing = { x: px, y: py, r, edit: !!ring.edit, s: cam.s };
    }
    // 이름표가 설 자리(layout이 정한다). 판과 기둥과 땅 점의 크기는 발표장의 큰 화면에서 1.5배다
    const big = () => W >= 1700 && window.innerHeight >= 880;
    const post = (side) => (side.indexOf('tall') === 0 ? (big() ? 54 : 40) : (big() ? 16 : 12));
    const TAIL = () => (big() ? 21 : W >= 600 ? 7 : 14);   // 비스듬한 판에서 기둥까지의 거리
    const FOOT = 3;        // 땅 점의 반지름
    let sorted = '';
    let dotted = '';
    let wheeled = 0;       // 마지막 휠 시각. 휠이 도는 동안에는 이름표가 자리를 바꾸지 않는다
    let settle = 0;
    let laid = '';         // 마지막으로 자리를 고른 때의 카메라와 크기
    let calm = 0;          // 이름표의 내용(글자, 상태, 순서)이 마지막으로 바뀐 때
    let hush = 0;
    const QUIET = 180;
    function declutter() {
      // 날아가는 동안에는 도착할 크기로 정해 두어 이름표가 깜빡이지 않게 한다
      const at = fly ? fly.to : cam;
      const key = [at.s.toFixed(4), at.x.toFixed(1), at.y.toFixed(1), W, H, pad.bottom, JSON.stringify(blocks)].join();
      if (sorted === key) return;
      // 끌거나 벌리거나 휠을 돌리는 동안에는 이름표가 자리를 바꾸지 않는다(깜빡이지 않게). 손을 떼면 다시 본다.
      // 범위의 가장자리를 끄는 동안은 가게가 바뀌므로 그대로 본다
      if (sorted && ((holding && !edging) || performance.now() - wheeled < 220)) return;
      const c = centre();
      const X = (x) => (x - at.x) * at.s + c.x;
      const Y = (y) => (y - at.y) * at.s + c.y;
      const all = [...els.values()];
      const items = all.map((e) => ({ id: e.el.dataset.id || String(all.indexOf(e)), e, x: X(e.x), y: Y(e.y), w: e.w && !e.icon ? e.w : 0, h: e.w && !e.icon ? e.h : 0, rank: e.rank, must: e.must, prev: e.side, dot: e.dot }));
      const fixed = blocks.map((b) => ({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }));
      if (ring && ring.label && !plate.hidden && plate.offsetWidth) {
        const [px, py] = toPx(ring.x, ring.y);
        const pw = plate.offsetWidth / 2 + 4;
        const ph = plate.offsetHeight / 2 + 4;
        fixed.push({ x0: px - pw, y0: py - ring.r * cam.s - ph, x1: px + pw, y1: py - ring.r * cam.s + ph });
      }
      if (data) data.st.forEach((s) => fixed.push({ x0: X(s.x) - 12, y0: Y(s.y) - 12, x1: X(s.x) + 62, y1: Y(s.y) + 12, soft: true }));
      // 범위의 가운데가 역이면 그 노선 배지는 판도, 접힌 가게의 그림 배지도 덮지 않는다(바로 옆 가게의 가는 기둥만 지나갈 수 있다)
      const mx = ring ? X(ring.x) : c.x;
      const my = ring ? Y(ring.y) : c.y;
      const mr = big() ? 15 : 12;
      const mark = here && here.classList.contains('is-station') ? { x0: mx - mr, y0: my - mr, x1: mx + mr, y1: my + mr } : null;
      if (mark) fixed.push(Object.assign({ plate: true }, mark));
      const env = { W, H, bottom: H - pad.bottom, blocks: fixed, post: { short: post('up'), tall: post('tall') }, tail: TAIL(), foot: FOOT };
      // 카메라는 그대로이고 내용만 바뀌는 동안(결과 장면에서 가게가 하나씩 켜질 때)은 이름표가 움직이지 않고 글자만 바뀐다
      // (DESIGN_SPEC 4). 잠잠해진 뒤에 한 번만 자리를 다시 고른다. 다만 바뀐 글자 때문에 판이 겹치거나 잘리면 바로 고른다
      const since = performance.now() - calm;
      if (laid === key && since < QUIET && holds(items, env)) {
        clearTimeout(hush);
        hush = setTimeout(ask, QUIET - since + 16);
        return;
      }
      sorted = key;
      laid = key;
      let got = layout(items, env);
      // 20시 30분: 접힌 채로 여는 가게의 불빛 배지는 이름표가 덮지 않는다. 덮이면 그 배지 자리를 막아 두고 한 번 더 고른다
      const phase = phaseOf();
      const placedOf = (g) => items.map((it) => g.get(it.id)).filter((r) => r && r.box);
      const lit = items.filter((it) => got.get(it.id).dot && it.w && badgeOn(it.e, phase) && it.e.el.classList.contains('is-open')).map((it) => badgeBox(it));
      if (lit.length && placedOf(got).some((r) => lit.some((b) => meet(b, r.box, 1) || meet(b, r.stem, 0)))) {
        env.blocks = fixed.concat(lit);
        got = layout(items, env);
      }
      // 시험 도구가 읽는다(이름표가 무엇을 보고 자리를 골랐는지)
      host.mapLayout = { env, items: items.map((it) => ({ id: it.id, x: Math.round(it.x), y: Math.round(it.y), w: it.w, h: it.h, rank: it.rank, must: !!it.must, got: got.get(it.id).dot ? 'dot' : got.get(it.id).side })) };
      items.forEach((it) => {
        const e = it.e;
        const r = got.get(it.id);
        e.dot = !!e.w && (!r || !!r.dot);
        e.side = e.dot || !r || r.dot ? '' : r.side;
        // 길 이름이 피할 자리는 땅 점에서 잰 거리로 둔다(지도가 움직여도 함께 움직인다)
        e.lay = e.side ? { x0: r.box.x0 - it.x, y0: r.box.y0 - it.y, x1: r.box.x1 - it.x, y1: r.box.y1 - it.y } : null;
        e.el.classList.toggle('is-dot', e.dot);
        if (e.el.dataset.side !== e.side) e.el.dataset.side = e.side;
      });
      hits(items, got);
      badges(items, got, fixed.filter((b) => !b.soft).concat(mark ? [mark] : []), phase);
      // 바탕에 쓴 역 이름은 그림만 남은 가게를 피한다. 그 가게가 바뀌었으면 바탕을 다시 그린다
      const icons = all.filter((e) => e.dot).map((e) => e.el.dataset.id + (e.badge ? '+' : '')).sort().join();
      if (icons !== dotted) { dotted = icons; ask(); }
      // 자리가 정해졌다: 광고 칩처럼 이름표를 피해야 하는 것이 다시 잰다(js/mapview.js)
      if (on && typeof on.laid === 'function') on.laid();
    }
    // 접힌 가게의 그림 배지: 땅 점 위 3px의 22px 원(css/map.css의 .pin-shop.is-dot > .pin-glyph)
    const BADGE = { r: 11, lift: 18 };
    const meet = (a, b, g) => a.x0 < b.x1 + g && b.x0 < a.x1 + g && a.y0 < b.y1 + g && b.y0 < a.y1 + g;
    const badgeBox = (it) => ({ x0: it.x - BADGE.r, y0: it.y - BADGE.lift - BADGE.r, x1: it.x + BADGE.r, y1: it.y - BADGE.lift + BADGE.r });
    function phaseOf() { const app = host.closest ? host.closest('[data-phase]') : null; return app ? app.dataset.phase : ''; }
    // 그 단계에서 접힌 가게가 배지를 두는지(css/map.css: 20시 30분에는 여는 가게만, 보고서에는 땅 점만)
    function badgeOn(e, phase) {
      const cls = e.el.classList;
      return !cls.contains('is-tiny') && !!e.el.querySelector('.pin-glyph') && phase !== 'report' && (phase !== 'result' || cls.contains('is-open'));
    }
    // 배지는 이름표, 기둥, 남의 땅 점, 다른 배지, 역 배지, 지도 단추와 겹치지 않을 때만 둔다. 겹치면 땅 점만 남긴다(is-bare).
    // 여는 가게, 내 예약과 내 가게, 앞선 가게의 배지가 먼저 자리를 얻는다. 여는 가게의 불빛 배지는 남의 땅 점은 덮을 수 있다
    function badges(items, got, stops, phase) {
      const taken = [];
      items.forEach((it) => { const r = got.get(it.id); if (r && r.box) taken.push(r.box, r.stem); });
      const feet = items.map((it) => ({ it, b: { x0: it.x - 4, y0: it.y - 4, x1: it.x + 4, y1: it.y + 4 } }));
      const first = (it) => { const c = it.e.el.classList; return c.contains('is-open') ? 0 : c.contains('is-mine') || c.contains('is-own') ? 1 : 2; };
      const want = items.filter((it) => it.e.dot && badgeOn(it.e, phase)).sort((p, q) => first(p) - first(q) || p.rank - q.rank);
      const shown = [];
      items.forEach((it) => { it.e.badge = false; });
      want.forEach((it) => {
        const open = (b) => b.x0 >= 1 && b.y0 >= 1 && b.x1 <= W - 1 && b.y1 <= H - pad.bottom - 1 &&
          !stops.some((k) => meet(b, k, 2)) && !taken.some((k) => meet(b, k, 2)) && !shown.some((k) => meet(b, k, 2)) &&
          !feet.some((f) => f.it !== it && meet(b, f.b, 1));
        for (const [dx,dy] of [[0,0],[18,18],[-18,18],[0,36],[13,5],[-13,5],[13,31],[-13,31],[28,-8],[-28,-8],[26,37],[-26,37],[0,-18],[0,54]]) {
          const b = badgeBox({x:it.x+dx,y:it.y+dy});
          if (!open(b)) continue;
          it.e.badge = true;
          it.e.dx=dx; it.e.dy=dy;
          it.e.el.style.setProperty('--sign-x',dx+'px');
          it.e.el.style.setProperty('--sign-y',dy+'px');
          shown.push(b); break;
        }
      });
      items.forEach((it) => it.e.el.classList.toggle('is-bare', !!it.e.dot && !it.e.badge));
    }
    // 접힌 점과 24px 핀의 누르는 자리(44px, DESIGN_SPEC 4). 둘이 겹치면 가운데에서 나눈다(touchAreas).
    // 자리는 판과 점의 자리가 바뀔 때만 다시 정한다. 카메라가 옮기면 함께 옮겨 가므로 그대로 맞다
    function hits(items, got) {
      const list = [];
      items.forEach((it) => {
        const el = it.e.el;
        const r = got.get(it.id);
        const dot = !!it.e.dot;
        const pin = !dot && el.classList.contains('is-pin') && r && r.box;
        if (!dot && !pin) { if (it.e.hit) { it.e.hit = ''; ['t', 'r', 'b', 'l'].forEach((k) => el.style.removeProperty('--hit-' + k)); } return; }
        const box = dot ? { x0: it.x - TAP / 2, y0: it.y - TAP / 2, x1: it.x + TAP / 2, y1: it.y + TAP / 2 } : r.box;
        list.push({ e: it.e, box, cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2 });
      });
      const areas = touchAreas(list.map((q) => ({ x: q.cx, y: q.cy })), TAP);
      list.forEach((q, i) => {
        const a = areas[i];
        // 요소의 상자에서 잰 안쪽 여백(음수면 상자 밖으로 넓힌다). ::before는 테두리(핀 1px, 점 0) 안쪽에서 잰다
        const bw = q.e.dot ? 0 : 1;
        const v = { t: a.y0 - q.box.y0 - bw, r: q.box.x1 - a.x1 - bw, b: q.box.y1 - a.y1 - bw, l: a.x0 - q.box.x0 - bw };
        const key = [v.t, v.r, v.b, v.l].map((n) => n.toFixed(1)).join();
        if (q.e.hit === key) return;
        q.e.hit = key;
        Object.keys(v).forEach((k) => q.e.el.style.setProperty('--hit-' + k, v[k].toFixed(1) + 'px'));
      });
    }
    // 이름표와 땅 점이 지금 차지한 자리(px). 길 이름은 여기에 쓰지 않는다
    function taken() {
      const out = [];
      els.forEach((e) => {
        if (e.off) return;
        const [x, y] = toPx(e.x, e.y);
        out.push({ x0: x - 6, y0: y - 6, x1: x + 6, y1: y + 6 });
        if (e.dot && e.badge) out.push(badgeBox({x:x+(e.dx||0),y:y+(e.dy||0)}));
        if (e.lay) {
          out.push({ x0: x + e.lay.x0, y0: y + e.lay.y0, x1: x + e.lay.x1, y1: y + e.lay.y1 });
          out.push({ x0: x - 2, y0: y + e.lay.y1, x1: x + 2, y1: y });
        }
      });
      return out;
    }
    // 점으로 접힌 판이 펼쳐지면 얼마나 넓을지: 그림 칸, 이름, 수, 여백(css/map.css의 .pin-shop과 같은 값)
    const ruler = document.createElement('canvas').getContext('2d');
    const words2 = (e) => { const n = e.el.querySelector('.pin-name'); const m = e.el.querySelector('.pin-num'); return [n ? n.textContent : '', m ? m.textContent : '']; };
    // 펼친 판에서 잰 너비는 같은 글자인 동안 기억한다(점과 판 사이를 오가며 깜빡이지 않게)
    function measured(e) {
      const w = e.el.offsetWidth;
      if (w && !e.el.classList.contains('is-pin')) e.guess = { text: words2(e).join('|') + '|' + big(), w };
      return w;
    }
    function guess(e) {
      if (e.el.classList.contains('is-pin')) return e.w;
      const [n1, n2] = words2(e);
      const name = { textContent: n1 };
      const num = { textContent: n2 };
      const text = n1 + '|' + n2 + '|' + big();
      if (e.guess && e.guess.text === text) return e.guess.w;
      const k = big() ? 1.5 : 1;
      ruler.font = '600 ' + 14 * k + 'px ' + FONT;
      const tw = (s) => (s ? ruler.measureText(s).width - s.length * 0.14 * k : 0);
      const w = Math.ceil(tw(name && name.textContent) + tw(num && num.textContent) + 47 * k);
      e.guess = { text, w };
      return w;
    }
    function put(e) {
      const side = e.side || 'up';
      const up = 'translateY(calc(-100% - ' + (post(side) + FOOT) + 'px))';
      if (side.slice(-2) === '-r') return 'translateX(-' + TAIL() + 'px) ' + up;
      if (side.slice(-2) === '-l') return 'translateX(calc(-100% + ' + TAIL() + 'px)) ' + up;
      return 'translateX(-50%) ' + up;
    }
    function place() {
      // 판의 실제 너비를 잰다(글자 수가 단계마다 다르다). 점으로 접힌 판은 글자의 너비로 어림한다
      els.forEach((e) => {
        if (!e.w || e.icon) return;
        const w = e.el.classList.contains('is-dot') ? guess(e) : measured(e);
        if (w && Math.abs(w - e.w) > 1) { e.w = w; sorted = ''; calm = performance.now(); }
      });
      declutter();
      els.forEach((e) => {
        const [x, y] = toPx(e.x, e.y);
        const side = e.dot || !e.w ? '' : e.side || 'up';
        const t = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) ' + (side ? put(e) : 'translate(-50%,-50%)');
        if (e.t !== t) {
          e.t = t;
          e.el.style.transform = t;
          if (side) {
            e.el.style.setProperty('--post', post(side) + 'px');
            e.el.style.setProperty('--px', side.slice(-2) === '-r' ? TAIL() + 'px' : side.slice(-2) === '-l' ? 'calc(100% - ' + TAIL() + 'px)' : '50%');
          }
        }
        const off = x < -60 || y < -60 || x > W + 60 || y > H + 120;
        if (e.off !== off) { e.off = off; e.el.style.visibility = off ? 'hidden' : ''; }
      });
      flight();
      if (here) { const [x, y] = centrePx(); here.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)'; }
    }
    // 카메라가 날아가는 동안 판의 자리는 도착할 화면에 맞춰 정해 둔다. 그래서 작은 화면에서는 날아가는 몇 프레임 동안
    // 두 판이 겹칠 수 있다. 그동안만 뒤의 판(순서가 뒤인 것)을 숨기고, 도착하면 다시 보인다. 휴대폰 너비에서만(넓은 화면과 영상은 그대로)
    function flight() {
      const hide = new Set();
      if (fly && W < 600) {
        const boxes = [];
        els.forEach((e) => {
          if (!e.lay || e.dot || e.off) return;
          const [x, y] = toPx(e.x, e.y);
          boxes.push({ e, x0: x + e.lay.x0, y0: y + e.lay.y0, x1: x + e.lay.x1, y1: y + e.lay.y1 });
        });
        boxes.sort((a, b) => a.e.rank - b.e.rank);
        boxes.forEach((a, i) => {
          if (boxes.slice(0, i).some((b) => !hide.has(b.e) && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0)) hide.add(a.e);
        });
      }
      els.forEach((e) => {
        const h = hide.has(e);
        if (!!e.flyHid !== h) { e.flyHid = h; e.el.classList.toggle('is-flying', h); }
      });
    }
    const centrePx = () => (ring ? toPx(ring.x, ring.y) : [centre().x, centre().y]);
    let here = null;

    // ---------- 카메라 ----------
    function bound(c) {
      const b = limits.box;
      if (!b) return { x: c.x, y: c.y, s: clamp(c.s, limits.lo, limits.hi) };
      // 지도의 끝 너머 빈 바탕이 보이지 않게, 화면에 보이는 네모가 지도 안에 머문다
      const m = centre();
      const low = H - pad.bottom;
      const s = clamp(c.s, Math.max(limits.lo, W / (b.x1 - b.x0), low / (b.y1 - b.y0)), limits.hi);
      return { x: clamp(c.x, b.x0 + m.x / s, b.x1 - (W - m.x) / s), y: clamp(c.y, b.y0 + m.y / s, b.y1 - (low - m.y) / s), s };
    }
    function moveTo(to, ms) {
      const t = bound(to);
      if (reduced || !ms || !W) { fly = null; cam = t; ask(); return; }
      fly = { from: Object.assign({}, cam), to: t, t0: performance.now(), ms };
      ask();
    }
    // 네모(x0,y0,x1,y1)가 가려지지 않은 자리에 다 들어오게 한다. edge는 핀이 잘리지 않게 두는 px
    function fit(b, ms, edge) {
      size();
      const e = edge || 0;
      const w = Math.max(60, W - pad.left - pad.right - e * 2);
      const h = Math.max(60, H - pad.top - pad.bottom - e * 2);
      moveTo({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, s: Math.min(w / Math.max(1, b.x1 - b.x0), h / Math.max(1, b.y1 - b.y0)) }, ms);
    }
    function zoom(k, px, py) {
      const c = centre();
      const ax = px === undefined ? c.x : px;
      const ay = py === undefined ? c.y : py;
      const [mx, my] = toMap(ax, ay);
      const s = bound({ x: cam.x, y: cam.y, s: cam.s * k }).s;
      cam = bound({ x: mx - (ax - c.x) / s, y: my - (ay - c.y) / s, s });
      fly = null;
      ask();
    }
    // 범위를 V 밖으로 당기는 동안 장면마다: 지도가 범위의 가운데를 두고 작아지고, 범위는 손까지의 거리를 따른다(손이 가만히 있어도).
    // 빠르기는 150ms쯤에 걸쳐 오르고 내린다. 가장 큰 범위가 V에 여백까지 들어오는 크기에 다가가면 천천히 멈춘다
    function tug(now) {
      const dt = pull.t ? Math.min(50, now - pull.t) / 1000 : 0;
      pull.t = now;
      const at = spread();
      const r = reach(at);
      const v = r.v;
      const e = Math.min(at.x - v.x0, v.x1 - at.x, at.y - v.y0, v.y1 - at.y);
      // 누른 자리에서 밖으로 당긴 것이 확인되면 그 뒤로는 F에서 잰다(F 안으로 돌아와야 선다)
      if (pull.from && pullSpeed(r.d, r.f, e, pull.from) > 0) pull.from = 0;
      const floor = ring.max > 0 && r.f > 0 ? r.f / ring.max : 0;
      // 바닥(floor)까지 남은 몫. 가까워지면 빠르기를 줄여 부드럽게 선다
      const room = floor ? Math.max(0, Math.log(cam.s / floor)) : Infinity;
      const want = room < 0.003 ? 0 : Math.min(pullSpeed(r.d, r.f, e, pull.from), room / 0.12);
      // 멈출 때는 다음에 다시 당길 때 첫 장면부터 천천히 오르게 시각도 비운다
      const stop = () => { pull.v = 0; pull.t = 0; };
      if (!want && pull.v < 0.01) { stop(); return; }
      if (!dt) { ask(); return; }
      pull.v += (want - pull.v) * (1 - Math.exp(-dt / 0.05));
      const s = cam.s;
      if (cam.s > floor) zoom(Math.max(Math.exp(-pull.v * dt), floor / cam.s), r.cx, r.cy);
      // 지도의 끝(bound)에 닿아 더 작아지지 않으면 선다
      if (cam.s === s) { stop(); return; }
      // 휠과 같은 규칙: 작아지는 동안에는 이름표가 자리를 바꾸지 않고, 멈추면 한 번 다시 본다
      wheeled = performance.now();
      clearTimeout(settle);
      settle = setTimeout(ask, 240);
      // 지도가 1% 넘게 작아지면 그 뒤로는 원을 손 밑에 그린다(follow)
      if (cam.s < pull.s * 0.99) pull.auto = true;
      follow(at, false);
      ask();
    }
    // 가려지지 않은 자리 V, 범위의 가운데 C(px), 손까지의 거리 d, F(C를 둘러 V에 들어가는 가장 큰 원의 반지름에서 여백 18px을 뺀 것)
    function reach(at) {
      const v = { x0: pad.left, y0: pad.top, x1: W - pad.right, y1: H - pad.bottom };
      const [cx, cy] = centrePx();
      return { v, cx, cy, d: Math.hypot(at.x - cx, at.y - cy), f: Math.min(cx - v.x0, v.x1 - cx, cy - v.y0, v.y1 - cy) - 18 };
    }
    // 손까지의 거리를 범위로 알린다. 지도가 저절로 작아진 뒤로는(pull.auto) 원을 단위에 맞추지 않고 손 밑에 그리고(loose, 가장 큰 범위까지),
    // 손이 F 밖에 있는 동안에는 범위를 단위의 위쪽으로 맞춘다(up). 그래야 원이 손을 떠나 튀지 않고, 놓은 뒤에 맞출 때 지도가 되돌아 커지지 않는다
    function follow(at, every) {
      const r = reach(at);
      const m = r.d / cam.s;
      if (pull.auto) loose = ring.max > 0 ? Math.min(m, ring.max) : m;
      const up = pull.auto && r.d > r.f;
      if (every || up !== pull.up || Math.abs(m - pull.m) >= 1) { pull.m = m; pull.up = up; on.radius(m, up); }
    }
    // 손을 떼면 손 밑에 그리던 원이 맞춘 범위로 돌아간다. 손을 뗀 뒤에 맞추는 카메라(radiusEnd, 320ms)와 같은 시간에 같은 곡선으로
    function letGo() {
      if (loose === null) return;
      glide = reduced ? null : { from: loose, t0: performance.now() };
      loose = null;
      ask();
    }
    // 그릴 범위(m)
    function shown() {
      if (loose !== null) return loose;
      if (!glide) return ring.r;
      const t = clamp((performance.now() - glide.t0) / 320, 0, 1);
      if (t >= 1) { glide = null; return ring.r; }
      ask();
      return glide.from + (ring.r - glide.from) * ease(t);
    }

    // ---------- 손가락, 마우스, 키보드 ----------
    const touch = new Map();
    let drag = null;
    let moved = 0;
    let edging = false;
    let pull = null;        // 범위를 당기는 동안 { v 지금 빠르기, t 앞 장면의 시각, from 누른 자리의 거리(px, 밖으로 당기면 0), m 마지막으로 알린 범위(m), up 올려 맞추는지, s 누를 때의 배율, auto 지도가 저절로 작아졌는지 }
    let loose = null;       // 지도가 저절로 작아진 뒤 손 밑에 그리는 범위(m). 단위에 맞추지 않는다
    let glide = null;       // 손을 뗀 뒤 loose에서 맞춘 범위로 돌아가는 동안 { from, t0 }
    // 원의 가장자리를 잡았는지. 마우스는 가장자리 어디나, 손가락은 손잡이만. 원이 아주 작으면 안쪽은 지도를 끄는 자리로 남긴다
    function onEdge(e) {
      if (!ring || !ring.edit || touch.size !== 1) return false;
      const b = host.getBoundingClientRect();
      const [px, py] = centrePx();
      // 손가락은 왼쪽의 손잡이(↔)를 잡았을 때만 범위를 바꾼다. 지도를 밀다가 원의 선에 닿아 범위와 예약 수가 몰래 바뀌지 않게 한다
      if (e.pointerType !== 'mouse') return Math.hypot(e.clientX - b.left - (px - ring.r * cam.s), e.clientY - b.top - py) < 26;
      const off = Math.hypot(e.clientX - b.left - px, e.clientY - b.top - py) - ring.r * cam.s;
      const grip = 10;
      return off < grip + 4 && off > -Math.min(grip, ring.r * cam.s * 0.4);
    }
    function down(e) {
      if (e.button > 0) return;
      touch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touch.size === 1) moved = 0;
      drag = null;
      fly = null;
      letGo();
      edging = onEdge(e);
      pull = null;
      if (edging) {
        const b = host.getBoundingClientRect();
        const [px, py] = centrePx();
        pull = { v: 0, t: 0, from: Math.hypot(e.clientX - b.left - px, e.clientY - b.top - py), m: 0, up: false, s: cam.s, auto: false };
      }
    }
    function spread() {
      const p = [...touch.values()];
      const b = host.getBoundingClientRect();
      const x = p.reduce((a, q) => a + q.x, 0) / p.length - b.left;
      const y = p.reduce((a, q) => a + q.y, 0) / p.length - b.top;
      return { x, y, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
    }
    function move(e) {
      if (!touch.has(e.pointerId)) return;
      const before = drag || spread();
      touch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const now = spread();
      moved += Math.hypot(now.x - before.x, now.y - before.y) + Math.abs(now.d - before.d);
      drag = now;
      if (moved < 6) return;
      if (!holding) {
        holding = true;
        if (!edging) host.classList.add('is-moving');
        touch.forEach((v, id) => { try { host.setPointerCapture(id); } catch (err) { /* 이미 놓았다 */ } });
        if (!edging) on.moved();
      }
      if (edging) {
        if (pull) follow(now, true);
        // 손이 V 밖으로 나가면 다음 장면부터 지도가 저절로 작아진다(tug)
        ask();
        return;
      }
      cam = bound({ x: cam.x - (now.x - before.x) / cam.s, y: cam.y - (now.y - before.y) / cam.s, s: cam.s });
      if (before.d && now.d) zoom(now.d / before.d, now.x, now.y);
      ask();
    }
    function up(e) {
      if (!touch.delete(e.pointerId)) return;
      drag = null;
      pull = null;
      letGo();
      if (touch.size) return;
      if (holding) {
        holding = false;
        host.classList.remove('is-moving');
        ask();
        if (edging) on.radiusEnd();
      }
      edging = false;
    }
    // 지도의 빈 자리를 누르면 그 자리가 범위의 가운데가 된다
    function tap(e) {
      if (!ring || !ring.edit || moved >= 6 || e.target.closest('button')) return;
      const b = host.getBoundingClientRect();
      const [x, y] = toMap(e.clientX - b.left, e.clientY - b.top);
      const at = bound({ x, y, s: cam.s });
      on.center(at.x, at.y);
    }
    // 끌고 나서 놓은 자리의 핀이 눌리지 않게 한다
    function click(e) { if (e.detail && moved >= 6) { e.preventDefault(); e.stopPropagation(); moved = 0; } }
    function wheel(e) {
      e.preventDefault();
      const b = host.getBoundingClientRect();
      wheeled = performance.now();
      zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 20 : 1), -160, 160) * 0.0022), e.clientX - b.left, e.clientY - b.top);
      on.moved();
      // 휠이 멈추면 이름표의 자리를 다시 본다
      clearTimeout(settle);
      settle = setTimeout(ask, 240);
    }
    function key(e) {
      if (e.target !== host || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (step) moveTo({ x: (fly || { to: cam }).to.x + (step[0] * 50) / cam.s, y: (fly || { to: cam }).to.y + (step[1] * 50) / cam.s, s: cam.s }, 140);
      else if (e.key === '+' || e.key === '=') zoom(1.3);
      else if (e.key === '-' || e.key === '_') zoom(1 / 1.3);
      else if (e.key === 'Enter' && ring && ring.edit) { e.preventDefault(); on.center((fly || { to: cam }).to.x, (fly || { to: cam }).to.y); return; } else return;
      e.preventDefault();
      on.moved();
    }
    host.addEventListener('pointerdown', down);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
    // 손가락은 처음 닿은 요소가 먼저 잡고 있다가 지도로 넘어온다. 그때 놓은 것으로 보지 않는다
    host.addEventListener('lostpointercapture', (e) => { if (e.target === host) up(e); });
    host.addEventListener('click', click, true);
    host.addEventListener('click', tap);
    host.addEventListener('wheel', wheel, { passive: false });
    host.addEventListener('keydown', key);

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => requestAnimationFrame(size)) : null;
    if (ro) ro.observe(host);
    size();

    return {
      pins,
      // 바탕을 바꾼다. 같은 자료이면 그대로 둔다
      show(raw) {
        if (!raw || (data && data.raw === raw)) return;
        data = Object.assign(prepare(raw), { raw });
        shot = null;
        ask();
      },
      limit(lo, hi, box) { limits = { lo, hi, box: box || null }; },
      // 가려지는 자리(아래 판, 위의 찾기 칸)
      inset(p) {
        const n = Object.assign({ top: 0, right: 0, bottom: 0, left: 0 }, p);
        if (['top', 'right', 'bottom', 'left'].every((k) => Math.abs(n[k] - pad[k]) < 1)) return false;
        pad = n;
        shot = null;
        ask();
        return true;
      },
      ring(r) { ring = r; ask(); },
      // 가게까지의 선 { x0, y0, x1, y1, points, label, kind } 또는 null (js/way.js가 그린다)
      way(r) {
        const same = r === route || (r && route && r.key && route.key && r.key === route.key) || JSON.stringify(r) === JSON.stringify(route);
        if (!same) { route = r; ask(); }
      },
      poke() { ask(); },
      // 문 연 가게 자리 [{x, y}]. 3D에서는 가게마다 문 앞의 불이 80ms씩 차례로 켜진다
      glow(list) {
        if (JSON.stringify(list) === JSON.stringify(glow)) return;
        glow = list;
        if (three) three.lamps(glow); else keepOld();
        ask();
      },
      // 단계(#app의 data-phase)에 따라 지도의 빛을 바꾼다: 16시, 17시부터, 20시 30분, 다음 날
      light(phase) {
        const name = PHASE[phase] || 'day16';
        if (name === sky.name) return;
        sky = colours(name);
        host.style.backgroundColor = sky.ground;
        host.dataset.light = name;
        if (three) three.step(name); else keepOld();
        ask();
      },
      get mode() { return three ? '3d' : flat ? '2d' : 'starting'; },
      get why() { return flat; },
      get stats() { return three ? { tier: three.tier, gpu: three.gpu, build: three.build, firstFrame: three.firstFrame } : null; },
      // 이름표가 피할 네모들(지도 단추, 알약, 출처). 손으로 옮기는 동안에는 이름표가 자리를 바꾸지 않고, 손을 뗀 뒤에 다시 본다
      avoid(list) { const n = list || []; if (JSON.stringify(n) !== JSON.stringify(blocks)) { blocks = n; ask(); } },
      // 가게끼리 잇는 선은 그리지 않는다(DESIGN_SPEC 6). 부르는 곳이 깨지지 않게 함수만 남긴다
      links() {},
      here(el) {
        if (here === el) return;
        if (here) here.remove();
        here = el;
        if (el) pins.prepend(el);
        ask();
      },
      // 핀: id마다 요소 하나. x, y는 지도 좌표, w와 h는 이름표의 크기(0이면 겹침을 보지 않는 점), rank는 먼저 보여 줄 차례
      pin(id, el, x, y, o) {
        const p = Object.assign({ w: 0, h: 0, rank: 0, must: false, icon: false }, o);
        const had = els.get(id);
        const same = had && had.el === el;
        // w0은 부르는 쪽이 준 어림, w는 place()가 잰 너비다. 어림이 그대로면 잰 너비와 지금 자리(쪽, 점)를 지킨다.
        // 그렇지 않으면 상태 글자가 바뀔 때마다 자리를 처음부터 다시 골라서 이름표가 깜빡인다
        if (same && had.x === x && had.y === y && had.w0 === p.w && had.h === p.h && had.rank === p.rank && had.must === p.must && had.icon === p.icon) return;
        if (had && !same) had.el.remove();
        const keep = same ? { t: had.t, off: had.off, dot: had.dot, side: had.side, lay: had.lay, guess: had.guess, w: had.w0 === p.w && had.w ? had.w : p.w } : {};
        els.set(id, Object.assign({ el, x, y, t: '', off: false, dot: false, side: '' }, p, { w0: p.w }, keep));
        if (el.parentNode !== pins) pins.appendChild(el);
        sorted = '';
        calm = performance.now();
        ask();
      },
      unpin(id) { const e = els.get(id); if (e) { e.el.remove(); els.delete(id); sorted = ''; calm = performance.now(); ask(); } },
      get ids() { return [...els.keys()]; },
      fit, moveTo, zoom,
      get cam() { return Object.assign({}, fly ? fly.to : cam); },
      get edging() { return edging && holding; },
      reduce(v) { reduced = !!v; if (three) three.reduce(reduced); },
    };
  }

  // 누르는 자리: 가운데마다 size x size의 네모. 두 네모가 겹치면 둘 사이의 가운데 선(더 멀리 떨어진 쪽의 축)에서 나눈다.
  // 그래서 어느 두 자리도 겹치지 않고, 이웃이 먼 점과 핀은 44px을 다 갖는다
  const TAP = 44;
  function touchAreas(centres, size) {
    const s = (size || TAP) / 2;
    const out = centres.map((c) => ({ x0: c.x - s, y0: c.y - s, x1: c.x + s, y1: c.y + s }));
    for (let i = 0; i < out.length; i += 1) {
      for (let j = i + 1; j < out.length; j += 1) {
        const a = out[i];
        const b = out[j];
        if (Math.min(a.x1, b.x1) <= Math.max(a.x0, b.x0) || Math.min(a.y1, b.y1) <= Math.max(a.y0, b.y0)) continue;
        const dx = centres[j].x - centres[i].x;
        const dy = centres[j].y - centres[i].y;
        if (Math.abs(dx) >= Math.abs(dy)) {
          const mid = (centres[i].x + centres[j].x) / 2;
          const [l, r] = dx >= 0 ? [a, b] : [b, a];
          l.x1 = Math.min(l.x1, mid);
          r.x0 = Math.max(r.x0, mid);
        } else {
          const mid = (centres[i].y + centres[j].y) / 2;
          const [t, d] = dy >= 0 ? [a, b] : [b, a];
          t.y1 = Math.min(t.y1, mid);
          d.y0 = Math.max(d.y0, mid);
        }
      }
    }
    return out;
  }

  A.map = { mount, layout, holds, geometry, labelFree, touchAreas, pullSpeed, PULL, TAP, LINES, lineOf, SIDES: SIDE_NAMES, CREDIT: '© OpenStreetMap contributors' };
  if (typeof module !== 'undefined') module.exports = A.map;
})(globalThis.Alley = globalThis.Alley || {});
