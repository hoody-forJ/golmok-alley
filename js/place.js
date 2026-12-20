// 고른 범위(가운데와 반경)에서 가상 가게를 정한다. 지도는 성수 한 장이다.
// 같은 범위이면 어느 기기에서나 같은 가게가 같은 자리에 나온다. 난수 대신 가운데에서 만든 씨앗만 쓴다.
// 좌표는 성수역(ORIGIN)에서 잰 m. x는 동쪽, y는 남쪽이 +이다.
(function (A) {
  // 지도 파일의 원점과 1도의 길이(m). tests/place.test.js가 파일과 견준다
  const ORIGIN = Object.freeze({ lat: 37.544569, lon: 127.056102, kx: 88373, ky: 110988 });
  const WALK = 67;         // 1분에 걷는 m (시속 4km)
  const SNAP = 10;         // 가운데는 10m 칸에 맞춘다
  const ROUGH = 100;       // 기기의 위치는 읽자마자 100m 칸으로 줄인다
  const R_MIN = 10;
  const R_MAX = 500;       // 성수동 안 어디에서나 이만큼은 지도를 벗어나지 않는다
  const OFF_ROAD = 60;     // 길에서 이보다 먼 자리(공원, 강)는 가까운 길로 옮긴다
  const FAR = 5000;
  const APART = 12;        // 두 가게는 이보다 가까이 서지 않는다
  const F = (list) => Object.freeze(list.map((s) => Object.freeze(s)));
  // x는 가운데에서 걷는 거리(m), crowd는 20시 30분까지 모이는 가상 손님의 예약이다
  const BASE = F([
    { id: 'A', trade: 'cafe', x: 36, side: 0, k: 4, m: 10, crowd: 9, mine: true },
    { id: 'B', trade: 'dessert', x: 65, side: 0, k: 4, m: 10, crowd: 11, mine: false },
    { id: 'C', trade: 'goods', x: 80, side: 0, k: 4, m: 8, crowd: 8, mine: false },
    { id: 'D', trade: 'cafe', x: 98, side: 0, k: 4, m: 10, crowd: 12, mine: false },
    { id: 'E', trade: 'dessert', x: 48, side: 1, k: 4, m: 10, crowd: 10, mine: false },
    { id: 'F', trade: 'food', x: 72, side: 1, k: 4, m: 6, crowd: 3, mine: false },
    { id: 'G', trade: 'goods', x: 90, side: 1, k: 4, m: 10, crowd: 6, mine: false },
    { id: 'H', trade: 'cafe', x: 122, side: 1, k: 6, m: 10, crowd: 11, mine: false }
  ]);
  // 반경을 넓히면 하나씩 더 들어오는 가게. K는 이웃이 일곱 곳이어야 연다
  const MORE = F([
    { id: 'I', trade: 'dessert', x: 170, side: 0, k: 5, m: 8, crowd: 9, mine: false },
    { id: 'J', trade: 'food', x: 230, side: 1, k: 4, m: 7, crowd: 4, mine: false },
    { id: 'K', trade: 'goods', x: 280, side: 0, k: 7, m: 6, crowd: 7, mine: false },
    { id: 'L', trade: 'cafe', x: 330, side: 1, k: 4, m: 12, crowd: 8, mine: false }
  ]);
  const ALL = F(BASE.concat(MORE));
  // 가상 가게의 후기 수(n), 별점(r), 찾는 말(words). 시연용 가상 값이다. 화면에는 '가상'이라는 말과 함께만 나온다.
  // 찾는 말 '커피'는 카페 A를 맨 앞에 두고, 커피, 디저트, 소품은 처음 범위에서 두 곳 이상에 맞는다 (tests/search.test.js).
  // tags는 추천하는 여섯 태그 가운데 그 가게가 가진 것이다 (FACTS_RULES A15. #은 화면에서 붙인다). 카페 A~H는 A15에 적힌 그대로,
  // 범위를 넓히면 들어오는 I~L은 업종과 찾는 말에 맞게 골랐다. 후기 수는 #디카페인과 #조용한대화에서 카페 A가 맨 앞이 되게 한 값이다
  const REVIEWS = Object.freeze({
    A: Object.freeze({ n: 128, r: 4.7, words: Object.freeze(['커피', '라떼', '조용한 곳', '노트북']), tags: Object.freeze(['술없이2차', '조용한대화', '디카페인']) }),
    B: Object.freeze({ n: 186, r: 4.5, words: Object.freeze(['디저트', '케이크', '빵']), tags: Object.freeze(['술없이2차', '심야디저트', '조용한대화']) }),
    C: Object.freeze({ n: 64, r: 4.3, words: Object.freeze(['소품', '선물', '문구', '엽서']), tags: Object.freeze(['술없이2차', '감성소품']) }),
    D: Object.freeze({ n: 212, r: 4.6, words: Object.freeze(['커피', '원두', '넓은 곳']), tags: Object.freeze(['술없이2차', '디카페인', '혼자작업']) }),
    E: Object.freeze({ n: 41, r: 4.4, words: Object.freeze(['디저트', '마카롱', '조용한 곳']), tags: Object.freeze(['술없이2차', '심야디저트', '조용한대화']) }),
    F: Object.freeze({ n: 97, r: 4.2, words: Object.freeze(['식사', '숯불구이', '고기']), tags: Object.freeze(['조용한대화', '술없이2차']) }),
    G: Object.freeze({ n: 23, r: 4.1, words: Object.freeze(['소품', '그릇', '조용한 곳']), tags: Object.freeze(['감성소품', '술없이2차']) }),
    H: Object.freeze({ n: 12, r: 4.8, words: Object.freeze(['커피', '핸드드립', '조용한 곳']), tags: Object.freeze(['조용한대화', '디카페인', '혼자작업']) }),
    I: Object.freeze({ n: 75, r: 4.2, words: Object.freeze(['디저트', '빙수', '아이스크림']), tags: Object.freeze(['심야디저트', '술없이2차']) }),
    J: Object.freeze({ n: 33, r: 4.5, words: Object.freeze(['식사', '덮밥', '혼밥']), tags: Object.freeze(['술없이2차', '조용한대화']) }),
    K: Object.freeze({ n: 140, r: 4.3, words: Object.freeze(['소품', '향초', '꽃']), tags: Object.freeze(['감성소품']) }),
    L: Object.freeze({ n: 58, r: 4.6, words: Object.freeze(['커피', '차', '넓은 곳']), tags: Object.freeze(['디카페인', '혼자작업']) })
  });
  const reviews = (id) => (Object.prototype.hasOwnProperty.call(REVIEWS, id) ? REVIEWS[id] : null);
  // 처음 반경: 여덟 가게가 모두 들어오는 가장 작은 50m 배수
  const FIRST_R = Math.ceil(Math.max(...BASE.map((s) => s.x)) / 50) * 50;
  // 성수역. 지도의 원점이다 (tests/place.test.js가 지도 파일의 역 자리와 견준다)
  const DEFAULT = Object.freeze({ cx: 0, cy: 0, r: FIRST_R });

  const isInt = (n) => Number.isInteger(n);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const round = (v, unit) => { const n = Math.round(v / unit) * unit; return n === 0 ? 0 : n; };

  function valid(p) {
    return p !== null && typeof p === 'object' && [p.cx, p.cy, p.r].every((n) => isInt(n) && n % SNAP === 0) &&
      Math.abs(p.cx) <= FAR && Math.abs(p.cy) <= FAR && p.r >= R_MIN && p.r <= R_MAX;
  }
  const same = (a, b) => !!a && !!b && a.cx === b.cx && a.cy === b.cy && a.r === b.r;

  // ---------- 지도의 끝 ----------
  // 지도 파일이 알려 주는 네모, 성수동의 테두리(dong), 그 안의 길 위의 점(spots)
  const bounds = (data) => (data ? { x0: data.w, y0: data.n, x1: data.e, y1: data.s, dong: data.dong, spots: busy(data) } : null);
  // 둘레 100m에 길 위의 점이 여덟 개는 있는 점만 쓴다. 가게 여덟 곳이 겹치지 않고 설 수 있는 자리다
  const busyOf = new WeakMap();
  function busy(data) {
    if (!busyOf.has(data)) {
      const near = (a) => {
        let n = 0;
        return data.spots.some((b) => Math.abs(a[0] - b[0]) <= 100 && Math.hypot(a[0] - b[0], a[1] - b[1]) <= 100 && (n += 1) >= 8);
      };
      busyOf.set(data, data.spots.filter(near));
    }
    return busyOf.get(data);
  }
  // 테두리 안인지 (짝수-홀수 규칙)
  function within(b, x, y) {
    let hit = false;
    (b.dong || []).forEach((p) => {
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
      }
    });
    return hit;
  }
  // 성수동 밖이나 길에서 먼 자리는 가장 가까운 길 위의 점으로 옮긴다
  function onStreet(b, x, y) {
    if (!b.spots || !b.spots.length) return { x, y };
    let best = null;
    let far = Infinity;
    b.spots.forEach((s) => { const d = Math.hypot(s[0] - x, s[1] - y); if (d < far) { far = d; best = s; } });
    return far <= OFF_ROAD && within(b, x, y) ? { x, y } : { x: round(best[0], SNAP), y: round(best[1], SNAP) };
  }
  const maxRadius = (b) => (!b ? R_MAX : Math.min(R_MAX, Math.floor(Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2 / SNAP) * SNAP));
  // 원이 지도 안에 들어오게 가운데를 당긴다. 칸에 맞추느라 다시 나가지 않게 안쪽 칸으로 줄인다
  function inside(b, x, y, r) {
    if (!b) return { x: round(x, SNAP), y: round(y, SNAP) };
    const at = onStreet(b, round(x, SNAP), round(y, SNAP));
    const fit = (v, lo, hi) => clamp(round(v, SNAP), Math.ceil(lo / SNAP) * SNAP, Math.max(Math.ceil(lo / SNAP), Math.floor(hi / SNAP)) * SNAP);
    return { x: fit(at.x, b.x0 + r, b.x1 - r), y: fit(at.y, b.y0 + r, b.y1 - r) };
  }
  // 화면에서 온 값을 칸과 지도의 끝에 맞춘다
  function make(cx, cy, r, b) {
    const size = clamp(round(Number.isFinite(r) ? r : FIRST_R, SNAP), R_MIN, maxRadius(b));
    const at = inside(b, Number.isFinite(cx) ? cx : DEFAULT.cx, Number.isFinite(cy) ? cy : DEFAULT.cy, size);
    return { cx: at.x, cy: at.y, r: size };
  }

  // ---------- 반경 ----------
  // 단위를 바꾼 뒤에도 지금 반경은 그대로이고, 다음에 누를 때 새 단위의 배수로 간다
  const bigger = (r, step, b) => Math.min(maxRadius(b), (Math.floor(r / step) + 1) * step);
  const smaller = (r, step) => Math.max(step, (Math.ceil(r / step) - 1) * step);
  // 끌어서 정한 거리를 단위에 맞춘다
  const snapRadius = (d, step, b) => clamp(round(d, step), step, Math.max(step, Math.floor(maxRadius(b) / step) * step));
  // 가게가 더 들어올 때까지 50m씩 넓힌 범위. 지도 안에서 더 들어올 가게가 없으면 null
  function wider(p, b) {
    const have = shops(p).length;
    for (let r = bigger(p.r, 50, b); ; r = bigger(r, 50, b)) {
      const next = make(p.cx, p.cy, r, b);
      if (shops(next).length > have) return next;
      if (r >= maxRadius(b)) return null;
    }
  }
  const minutes = (r) => Math.max(1, Math.round(r / WALK));
  // 성수동 지도 안의 역. 자리는 지도 파일(OpenStreetMap)의 역 자리 그대로다
  const STATIONS = Object.freeze(['성수역', '뚝섬역', '서울숲역']);
  const stations = (data) => STATIONS.map((n) => ((data && data.st) || []).find((s) => s.n === n)).filter(Boolean).map((s) => ({ name: s.n, x: s.x, y: s.y }));

  // ---------- 내 위치 ----------
  // 위도와 경도는 이 함수 밖으로 나가지 않는다. 돌려주는 것은 100m 칸에 맞춘 자리뿐이다
  function locate(lat, lon, b) {
    if (!b || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const x = (lon - ORIGIN.lon) * ORIGIN.kx;
    const y = -(lat - ORIGIN.lat) * ORIGIN.ky;
    return within(b, x, y) ? { x: round(x, ROUGH), y: round(y, ROUGH) } : null;
  }

  // ---------- 가게 ----------
  // 내 가게(A)는 언제나 있다
  function shops(place) {
    const r = valid(place) ? place.r : DEFAULT.r;
    return ALL.filter((s) => s.mine || s.x <= r).map((s) => Object.assign({}, s));
  }

  // ---------- 지도에 놓을 자리 ----------
  function seed(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
  }
  // 가운데에서 reach 안에 있는 길 위의 점. 큰 찻길(k 1)은 뺀다
  function along(roads, place, reach) {
    const out = [];
    (roads || []).forEach((road) => {
      if (road.k === 1) return;
      for (let i = 0; i + 3 < road.p.length; i += 2) {
        const [x, y, u, v] = road.p.slice(i, i + 4);
        const n = Math.max(1, Math.ceil(Math.hypot(u - x, v - y) / 8));
        for (let j = 0; j <= n; j += 1) {
          const px = Math.round(x + ((u - x) * j) / n) - place.cx;
          const py = Math.round(y + ((v - y) * j) / n) - place.cy;
          const d = Math.hypot(px, py);
          if (d <= reach) out.push({ x: px, y: py, d });
        }
      }
    });
    return out;
  }
  // 건물이나 실제 가게를 고르지 않고 길 위의 점만 쓴다. 걷는 거리에 가깝고 서로 떨어진 점을 가까운 가게부터 고른다.
  // 먼저 놓은 가게만 보고 고르므로 반경을 넓혀도 앞의 가게는 자리를 지킨다. 걷는 거리 안에 빈 길이 있으면 그보다 멀리 두지 않는다
  function put(list, place, roads) {
    const p = valid(place) ? place : DEFAULT;
    const turn = seed(p.cx + '|' + p.cy) * Math.PI * 2;
    const far = Math.max(...ALL.map((s) => s.x));
    const near = along(roads, p, far);
    const nearest = near.reduce((d, s) => Math.min(d, s.d), Infinity);
    const done = {};
    const taken = [];
    list.slice().sort((a, b) => a.x - b.x).forEach((shop) => {
      const i = ALL.findIndex((s) => s.id === shop.id);
      const gap = shop.x > 150 ? 90 : 66;
      const angle = turn + i * 2.39996;
      const ideal = { x: Math.round(Math.cos(angle) * shop.x * 0.9), y: Math.round(Math.sin(angle) * shop.x * 0.9) };
      let best = null;
      let cost = Infinity;
      const clear = (s) => taken.every((t) => Math.hypot(t.x - s.x, t.y - s.y) >= APART);
      // 길이 드문 곳에서는 앞의 가게와 겹치지 않는 자리가 나올 때까지 조금 더 멀리 본다
      let reach = Math.max(shop.x, nearest);
      while (reach < far && !near.some((s) => s.d <= reach && clear(s))) reach += 20;
      near.forEach((s) => {
        if (s.d > reach || !clear(s)) return;
        let c = (shop.x - s.d) * 0.6 + Math.hypot(s.x - ideal.x, s.y - ideal.y) * 0.25;
        taken.forEach((t) => { const q = Math.hypot(t.x - s.x, t.y - s.y); if (q < gap) c += (gap - q) * 4; });
        if (c < cost) { cost = c; best = s; }
      });
      const at = best || ideal;
      taken.push(at);
      done[shop.id] = { x: at.x + p.cx, y: at.y + p.cy };
    });
    return done;
  }

  A.place = { ORIGIN, WALK, SNAP, ROUGH, OFF_ROAD, R_MIN, BASE, DEFAULT, valid, same, make, bounds, maxRadius, stations, bigger, smaller, snapRadius, wider, minutes, locate, shops, put, REVIEWS, reviews };
  if (typeof module !== 'undefined') module.exports = A.place;
})(globalThis.Alley = globalThis.Alley || {});
