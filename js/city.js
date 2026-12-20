// 3D를 쓸 수 없을 때의 평면 지도: 건물에 높이를 주어 그린다. 바닥은 위에서 본 그대로 두고 벽만 위로 세워서, 거리와 범위 원은 지도와 똑같이 맞는다.
// 높이는 건물 넓이로 정한 값이다. 실제 층수가 아니다.
(function (A) {
  const UP = 0.62;         // 높이 1m를 지도에서 몇 m만큼 위로 올려 그릴지
  const FLOOR = 3.3;       // 한 층(m)
  const NEAR = 30;         // 문 연 가게의 건물을 찾는 거리(m)
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c) => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';

  // 자리마다 늘 같은 값이 나오는 0~1. 새로 그려도 건물이 달라지지 않는다
  function pick(x, y) { const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return n - Math.floor(n); }

  function area(p) { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; }

  // 건물 하나: 남쪽을 보는 벽만 남긴다(나머지는 지붕에 가려 보이지 않는다)
  function building(p) {
    const a = area(p);
    const size = Math.abs(a);
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    const floors = size < 45 ? 1 : Math.min(6, 2 + Math.floor(Math.sqrt(size) / 14) + Math.floor(pick(x0, y0) * 2));
    const walls = [];
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      const dx = p[j] - p[i];
      const dy = p[j + 1] - p[i + 1];
      const south = a > 0 ? -dx : dx;   // 바깥을 보는 방향의 y
      if (south < 0.4) { if (south <= 0) continue; }
      // 왼쪽에서 오른쪽으로 놓는다
      walls.push(dx > 0 ? [p[i], p[i + 1], p[j], p[j + 1]] : [p[j], p[j + 1], p[i], p[i + 1]]);
    }
    walls.sort((m, n) => (m[1] + m[3]) - (n[1] + n[3]));
    return { p, x0, y0, x1, y1, floors, h: floors * FLOOR * UP, walls, size };
  }
  function inside(b, x, y) {
    let on = false;
    for (let i = 0, j = b.p.length - 2; i < b.p.length; j = i, i += 2) {
      if ((b.p[i + 1] > y) !== (b.p[j + 1] > y) && x < ((b.p[j] - b.p[i]) * (y - b.p[i + 1])) / (b.p[j + 1] - b.p[i + 1]) + b.p[i]) on = !on;
    }
    return on;
  }
  // 역은 길 위에 떠 있는 승강장이라 건물로 세우지 않는다. 아래의 길이 비치게 그리고, 가게의 불도 켜지 않는다
  function prepare(list, stations) {
    const all = (list || []).map(building);
    all.forEach((b) => { b.station = b.size > 1500 && (stations || []).some((q) => inside(b, q.x, q.y)); });
    return all.sort((a, b) => a.y1 - b.y1);
  }

  // 점에서 건물의 벽까지 거리
  function away(b, x, y) {
    if (x < b.x0 - NEAR || x > b.x1 + NEAR || y < b.y0 - NEAR || y > b.y1 + NEAR) return Infinity;
    let d = Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      const j = (i + 2) % b.p.length;
      const vx = b.p[j] - b.p[i]; const vy = b.p[j + 1] - b.p[i + 1];
      const t = Math.max(0, Math.min(1, ((x - b.p[i]) * vx + (y - b.p[i + 1]) * vy) / (vx * vx + vy * vy || 1)));
      d = Math.min(d, Math.hypot(b.p[i] + vx * t - x, b.p[i + 1] + vy * t - y));
    }
    return d;
  }
  // 문 연 가게마다 불을 켤 건물. 불빛이 보이도록 남쪽 벽이 있는 건물을 먼저 고른다
  function homes(list, lamps) {
    const out = new Map();
    lamps.forEach((g) => {
      if (g.building) {
        const match = list.find(b=>b.p===g.building && !b.station);
        if (match && !out.has(match)) { out.set(match,g); return; }
      }
      let best = null;
      let low = Infinity;
      list.forEach((b) => {
        const d = away(b, g.x, g.y);
        if (d > NEAR || b.station || b.size < 30 || out.has(b)) return;
        const cost = d + (b.y1 > g.y + 6 ? 9 : 0) + (b.size < 70 ? 5 : 0);
        if (cost < low) { low = cost; best = b; }
      });
      if (best) out.set(best, g);
    });
    return out;
  }
  // 문 연 가게마다의 불: 바닥에 떨어지는 웅덩이 하나와, 보이는 벽(남쪽을 보는 벽)이 문 가까이 있으면 그 벽 1층에 이어진 통유리 한 줄.
  // 3D(js/scene3d.js)와 같은 생각이다: 위층의 창은 켜지 않고, 닫힌 가게와 다른 건물에는 불이 없다
  const POOL = { along: 92, across: 60 };   // 웅덩이의 크기(m)
  const SHOP = 16;                          // 가게 앞 통유리의 가장 긴 길이(m)
  const BAND = 10;                          // 문에서 이만큼(m) 안의 보이는 벽에만 통유리를 둔다
  function poolAt(d) {
    if (d >= 1) return 0;
    const u = d < 0.6 ? 0 : (d - 0.6) / 0.4;
    return Math.exp(-3.4 * d * d) * (1 - u * u * (3 - 2 * u));
  }
  function nearestOn(w, x, y) {
    const vx = w[2] - w[0]; const vy = w[3] - w[1]; const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - w[0]) * vx + (y - w[1]) * vy) / l2));
    return { t, d: Math.hypot(w[0] + vx * t - x, w[1] + vy * t - y), len: Math.sqrt(l2) };
  }
  // list: prepare()의 건물들, lamps: 문 연 가게 자리. 돌려주는 값: 가게마다 { x, y, angle, band: { b, w, t0, t1 } 또는 null }
  function lights(list, lamps) {
    const home = homes(list, lamps);
    const of = new Map();
    home.forEach((g, b) => of.set(g, b));
    return lamps.map((g) => {
      const b = of.get(g);
      let angle = 0;
      let band = null;
      if (b) {
        // 웅덩이는 문에 가장 가까운 벽을 따라 눕힌다
        let near = Infinity;
        for (let i = 0; i < b.p.length; i += 2) {
          const j = (i + 2) % b.p.length;
          const r = nearestOn([b.p[i], b.p[i + 1], b.p[j], b.p[j + 1]], g.x, g.y);
          if (r.len > 2 && r.d < near) { near = r.d; angle = Math.atan2(b.p[j + 1] - b.p[i + 1], b.p[j] - b.p[i]); }
        }
        let best = null;
        b.walls.forEach((w) => { const r = nearestOn(w, g.x, g.y); if (r.d <= BAND && r.len >= 3 && (!best || r.d < best.r.d)) best = { w, r }; });
        if (best) {
          const L = best.r.len; const m = Math.min(0.8, L * 0.12); const len = Math.min(SHOP, L - 2 * m);
          if (len >= 1.5) {
            const mid = Math.max(m + len / 2, Math.min(L - m - len / 2, best.r.t * L));
            band = { b, w: best.w, t0: (mid - len / 2) / L, t1: (mid + len / 2) / L };
          }
        }
      }
      return { x: g.x, y: g.y, angle, band };
    });
  }
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  // 평면 지도의 색은 단계의 표(js/map.js의 SKY)를 따른다. 남쪽을 보는 벽이 앞벽이고, 다른 벽은 조금 어둡다
  const DAY = { ground: '#E6E0D5', roof: '#FAF7F1', wall: '#D8CFC1', night: 0 };

  // c: 지도 좌표(m)로 맞춰진 그림판. v: 보이는 네모(m). s: 1m의 px. lamps: 문 연 가게 자리. pal: 단계의 색
  function draw(c, list, v, s, lamps, pal) {
    const P = pal || DAY;
    const night = !!P.night;
    const lit = night && lamps.length ? lights(list, lamps) : [];
    const roof = hex(P.roof);
    const front = hex(P.wall);
    const side = front.map((x) => Math.round(x * (night ? 0.88 : 0.94)));
    const seen = list.filter((b) => !b.station && b.x1 > v.x0 && b.x0 < v.x1 && b.y1 > v.y0 && b.y0 - b.h < v.y1);
    // 역의 승강장은 바닥보다 조금 밝은 판으로만
    c.fillStyle = rgb(mix(hex(P.ground), roof, 0.5));
    list.forEach((b) => {
      if (!b.station) return;
      c.beginPath();
      for (let i = 0; i < b.p.length; i += 2) { if (i) c.lineTo(b.p[i], b.p[i + 1]); else c.moveTo(b.p[i], b.p[i + 1]); }
      c.closePath();
      c.fill();
    });
    // 바닥에 붙은 그늘: 짧고 옅게
    c.fillStyle = night ? 'rgba(0,0,0,.22)' : 'rgba(60,50,40,.10)';
    c.beginPath();
    seen.forEach((b) => { for (let i = 0; i < b.p.length; i += 2) { if (i) c.lineTo(b.p[i] + 1.2, b.p[i + 1] + 1.2); else c.moveTo(b.p[i] + 1.2, b.p[i + 1] + 1.2); } c.closePath(); });
    c.fill();
    // 바닥의 빛 웅덩이: 건물보다 먼저 깔아 지붕이 덮는다. 겹치면 더해져 한 줄로 이어진다
    if (lit.length) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      lit.forEach((l) => {
        const r = POOL.along / 2;
        c.save();
        c.translate(l.x, l.y);
        c.rotate(l.angle);
        c.scale(1, POOL.across / POOL.along);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
        for (let k = 0; k <= 10; k += 1) g.addColorStop(k / 10, 'rgba(255,177,90,' + (poolAt(k / 10) * 0.6).toFixed(3) + ')');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.fill();
        c.restore();
      });
      c.restore();
    }
    const fronts = new Map();
    lit.forEach((l) => { if (l.band) fronts.set(l.band.w, l.band); });
    seen.forEach((b) => {
      for (const w of b.walls) {
        c.fillStyle = rgb(w[3] < w[1] - 0.5 || w[3] > w[1] + 0.5 ? side : front);
        quad(c, w, 0, 1, 0, b.h);
        c.fill();
        const f = fronts.get(w);
        if (f && s > 0.3) shopFront(c, f);
      }
      c.beginPath();
      for (let i = 0; i < b.p.length; i += 2) { if (i) c.lineTo(b.p[i], b.p[i + 1] - b.h); else c.moveTo(b.p[i], b.p[i + 1] - b.h); }
      c.closePath();
      c.fillStyle = rgb(roof);
      c.fill();
    });
  }
  // 벽의 한 조각. a~b는 벽의 가로 비율, lo~hi는 바닥에서의 높이
  function quad(c, w, a, b, lo, hi, keep) {
    const x = (t) => w[0] + (w[2] - w[0]) * t;
    const y = (t) => w[1] + (w[3] - w[1]) * t;
    if (!keep) c.beginPath();
    c.moveTo(x(a), y(a) - lo);
    c.lineTo(x(b), y(b) - lo);
    c.lineTo(x(b), y(b) - hi);
    c.lineTo(x(a), y(a) - hi);
    c.closePath();
  }
  // 가게 앞: 1층에 이어진 따뜻한 통유리 한 줄(끊기지 않는다)
  function shopFront(c, f) {
    const fh = FLOOR * UP;
    c.fillStyle = '#FFC27A';
    quad(c, f.w, f.t0, f.t1, fh * 0.09, Math.min(f.b.h - 0.2, fh * 0.88));
    c.fill();
  }

  // 도로의 기준점에서 가까운 건물의 입구를 고르고, 이름표는 같은 건물의 지붕에 고정한다.
  // 실제 상호를 알 수 없는 가상 가게다. 도보 안내에는 지붕 높이와 무관한 입구의 좌표를 쓴다.
  const sites = new WeakMap();
  function entrances(data) {
    if (sites.has(data)) return sites.get(data);
    const anchors = [];
    for (const b of prepare(data.bld, data.st)) {
      if (b.station || b.size < 42) continue;
      for (const wall of b.walls) {
        const [ax, ay, bx, by] = wall;
        const len = Math.hypot(bx - ax, by - ay);
        if (len < 4 || (bx - ax) / len < .22) continue;
        const nx = (ay - by) / len, ny = (bx - ax) / len;
        for (const u of len > 18 ? [.5, .25, .75] : [.5]) {
          const x = ax + (bx - ax) * u, y = ay + (by - ay) * u;
          for (const depth of [6, 4, 2.5, 1]) {
            const px = x - depth * nx, py = y - depth * ny;
            if (!inside(b, px, py) || !inside(b, x - .6*nx, y - .6*ny)) continue;
            const margin = Math.min(6, away(b, px, py));
            if (margin < .8) continue;
            anchors.push({ x, y, pinX:px, pinY:py - b.h, building:b.p,
              fee: (6 - margin)*1.9 + Math.max(0,13 - len)*1.25 + (1-ny)*7 + Math.abs(u-.5)*6 });
            break;
          }
        }
      }
    }
    sites.set(data, anchors);
    return anchors;
  }
  function storefronts(list, place, data) {
    const ref = A.place.put(list, place, data ? data.roads : []);
    if (!data || !data.bld || !data.bld.length) return ref;
    const all = entrances(data);
    const dist = (x,y) => Math.hypot(x-place.cx,y-place.cy);
    const candidates = all.filter(a=> Math.abs(a.x-place.cx)<550 && Math.abs(a.y-place.cy)<550);
    const chosen = [], taken = new Set();
    for (const shop of list.slice().sort((a,b)=>a.x-b.x || (a.id>b.id?1:-1))) {
      const refAt = ref[shop.id], bound = Math.max(shop.x,shop.mine?36:0);
      let found = null, best = Infinity;
      for (const a of candidates) {
        const d = dist(a.x,a.y), r = dist(a.pinX,a.pinY);
        if (Math.max(r,d)>Math.max(150,bound+24)) continue;
        const delta = Math.hypot(a.x-refAt.x,a.y-refAt.y);
        let score = delta*.81 + Math.abs(d-bound)*.7 + a.fee;
        score += Math.max(0,Math.max(d,r)-bound)*7 + Math.max(0,23-r)*4;
        if (taken.has(a.building)) score += 180;
        if (score>=best) continue;
        for (const q of chosen) {
          const gap = Math.hypot(a.pinX-q.pinX,a.pinY-q.pinY);
          if (q===chosen[0] && Math.abs(a.pinX-q.pinX)<40 && a.pinY<q.pinY && q.pinY-a.pinY<85) score+=25;
          score += Math.max(0,52-gap)*2.5 + Math.max(0,16-gap)*16;
          if (gap < 4) score=Infinity;
        }
        if (score<best) { best = score; found = a; }
      }
      if (found) {
        const {x,y,pinX,pinY,building}=found;
        ref[shop.id]={x,y,pinX,pinY,building};
        taken.add(building);chosen.push(found);
      }
    }
    return ref;
  }
  A.city = { prepare, draw, storefronts, homes, lights, poolAt, POOL, SHOP, UP };
  if (typeof module !== 'undefined') module.exports = A.city;
})(globalThis.Alley = globalThis.Alley || {});
