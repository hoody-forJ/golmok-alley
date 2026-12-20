// 지도의 3D 모형. 흰 건축 모형처럼 길과 건물을 세우고, 앱의 단계(16시, 17시부터, 20시 30분, 다음 날)에 따라 빛을 바꾼다.
// three.js r187(vendor/three-r187.min.js, MIT)이 window.THREE를 둔다. 없거나 그래픽 카드가 없으면 js/map.js가 평면 지도를 그린다.
// 좌표는 지도와 같다: 원점에서 잰 m(x 동쪽, y 남쪽), 높이 h(m). 화면 자리는 map.js의 toPx와 같고 높이 h는 0.62 h만큼 위로 올라간다.
// 그리는 일은 map.js가 시킬 때만 한다(가만히 있으면 그리지 않는다).
(function (A) {
  'use strict';
  const UP = 0.62;
  const FLOOR = 3.3;
  const DEPTH = 3000;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- 단계마다의 빛 (DESIGN_SPEC 6). 색은 화면에 나와야 하는 값이다 ----------
  const LIGHT = {
    day16: { az: 247.5, el: 36, ground: '#E6E0D5', road: '#F4F0E8', roof: '#FAF7F1', wall: '#D8CFC1', shadow: [92, 74, 52, 0.18], night: 0 },
    gold17: { az: 270, el: 20, ground: '#DDD1BF', road: '#EDE3D3', roof: '#F6EEDF', wall: '#CBB99F', shadow: [70, 48, 30, 0.24], night: 0 },
    night: { az: 200, el: 50, ground: '#16181C', road: '#22252B', roof: '#2A2D33', wall: '#1B1D22', shadow: null, night: 1 },
    morning: { az: 112.5, el: 32, ground: '#E3E7EB', road: '#F1F4F7', roof: '#FAFBFC', wall: '#D3DAE2', shadow: [60, 76, 96, 0.14], night: 0 }
  };
  // 앱의 단계(#app의 data-phase) -> 빛
  const PHASE = { intro: 'day16', condition: 'day16', pledge: 'gold17', result: 'night', report: 'morning' };
  const lightOf = (phase) => PHASE[phase] || 'day16';
  // 빛이 바뀌는 곡선: cubic-bezier(.45,0,.2,1)
  function bezier(p1x, p1y, p2x, p2y) {
    const cx = 3 * p1x; const bx = 3 * (p2x - p1x) - cx; const ax = 1 - cx - bx;
    const cy = 3 * p1y; const by = 3 * (p2y - p1y) - cy; const ay = 1 - cy - by;
    const fx = (t) => ((ax * t + bx) * t + cx) * t;
    const fy = (t) => ((ay * t + by) * t + cy) * t;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let lo = 0; let hi = 1; let t = x;
      for (let i = 0; i < 24; i += 1) { const v = fx(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
      return fy(t);
    };
  }
  const easeLight = bezier(0.45, 0, 0.2, 1);
  const LIGHT_MS = 1200;
  const LAMP_GAP = 80;     // 가게 불이 하나씩 켜지는 간격(ms)
  const LAMP_MS = 300;     // 한 가게의 불이 켜지는 시간(ms)

  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const toLin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const linHex = (h) => hex(h).map(toLin);
  // 해가 있는 쪽(지도 좌표: x 동쪽, y 위, z 남쪽)
  function sunDir(az, el) {
    const a = (az * Math.PI) / 180; const e = (el * Math.PI) / 180;
    return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
  }
  // 한 단계의 빛과 재질. 화면에서 바닥, 길, 지붕, 앞벽이 표의 색이 되도록 거꾸로 셈한다(톤 매핑 없음, 선형 빛).
  // 위를 보는 면: 하늘빛 + 햇빛 sin(el) = 1. 그늘은 하늘빛만 받아 표의 그늘색이 된다. 앞벽(남쪽을 보는 벽)은 하늘과 땅의 반사를 반씩 받는다
  function solve(name) {
    const s = LIGHT[name];
    const g = linHex(s.ground);
    let sky; let sun; let bounce;
    if (s.shadow) {
      const a = s.shadow[3];
      const shade = hex(s.ground).map((v, i) => toLin(v * (1 - a) + s.shadow[i] * a));
      sky = shade.map((v, i) => v / g[i]);
      const k = Math.sin((s.el * Math.PI) / 180);
      sun = sky.map((v) => (1 - v) / k);
      bounce = sky.map((v) => v * 0.55);
    } else {
      sky = [0.030, 0.033, 0.040];
      sun = [0, 0, 0];
      bounce = sky.map((v) => v * 0.6);
    }
    const d = sunDir(s.az, s.el);
    const front = sky.map((v, i) => (v + bounce[i]) / 2 + sun[i] * Math.max(0, d[2]));
    const up = sky.map((v, i) => v + sun[i] * d[1]);
    const albedo = (h, f) => linHex(h).map((v, i) => v / f[i]);
    const mat = { ground: albedo(s.ground, up), road: albedo(s.road, up), roof: albedo(s.roof, up), wall: albedo(s.wall, front) };
    // 반사율이 1을 넘지 않게 빛을 키운다
    let most = 0;
    Object.values(mat).forEach((c) => c.forEach((v) => { most = Math.max(most, v); }));
    const k = most > 0.92 ? most / 0.92 : 1;
    Object.keys(mat).forEach((key) => { mat[key] = mat[key].map((v) => v / k); });
    return { az: s.az, el: s.el, night: s.night, sky: sky.map((v) => v * k), bounce: bounce.map((v) => v * k), sun: sun.map((v) => v * k), mat };
  }
  function mixSolved(a, b, t) {
    const m = (x, y) => x.map((v, i) => lerp(v, y[i], t));
    let daz = b.az - a.az;
    if (daz > 180) daz -= 360;
    if (daz < -180) daz += 360;
    const mat = {};
    Object.keys(a.mat).forEach((k) => { mat[k] = m(a.mat[k], b.mat[k]); });
    return { az: a.az + daz * t, el: lerp(a.el, b.el, t), night: lerp(a.night, b.night, t), sky: m(a.sky, b.sky), bounce: m(a.bounce, b.bounce), sun: m(a.sun, b.sun), mat };
  }

  // ---------- 3D를 쓸지 ----------
  // env: { flag: '2d'|'3d'|'', three: bool, webgl2: bool, renderer: '이름' }. 돌려주는 값: '' 이면 3D, 아니면 평면 지도의 까닭
  function decide(env) {
    if (env.flag === '2d') return 'flag';
    if (!env.three) return 'no-three';
    if (!env.webgl2) return 'no-webgl2';
    if (env.flag !== '3d' && /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(env.renderer || '')) return 'software-renderer';
    return '';
  }
  // 처음 몇 장이 너무 느리면 평면 지도로 간다. times: 움직이는 동안 잰 장마다의 시간(ms)
  function tooSlow(times) {
    if (times.length < 24) return false;
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    return avg > 55;
  }
  // 화질: 넓은 화면과 진짜 그래픽 카드는 높게, 휴대폰은 낮게
  function tier(o) {
    const wide = Math.min(o.screenW, o.screenH) >= 700;
    return wide && o.maxTexture >= 8192 ? { name: 'high', shadow: 4096, dpr: Math.min(2, o.dpr) } : { name: 'low', shadow: 2048, dpr: Math.min(2, o.dpr) };
  }

  function hash(x, y) { const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return n - Math.floor(n); }
  function area(p) { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return a / 2; }
  function insidePoly(p, x, y) {
    let on = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) on = !on;
    }
    return on;
  }

  // ---------- 공원의 나무 ----------
  // 모형의 나무 하나의 크기(m): 잎의 반지름, 잎을 위아래로 누르는 비율, 줄기의 높이와 굵기
  const TREE = { r: 2.1, squash: 0.9, trunk: 1.1, stem: 0.22, step: 11, grove: 6 };
  // 공원(green 다각형) 안에 일정한 간격으로 조금씩 흩어 심는다. 공원이 아닌 곳에는 심지 않는다
  // 몇 그루만 들어가는 작은 공원에는 심지 않는다(외딴 공 몇 개는 잘못 그린 것처럼 보인다). 숲처럼 모여 보일 때만 심는다
  function treesIn(green, box) {
    const out = [];
    green.forEach((p) => {
      const here = [];
      let x0 = Infinity; let z0 = Infinity; let x1 = -Infinity; let z1 = -Infinity;
      for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
      if (x1 < box.x0 || x0 > box.x1 || z1 < box.z0 || z0 > box.z1) return;
      const S = TREE.step;
      for (let x = Math.ceil(x0 / S) * S; x < x1; x += S) {
        for (let z = Math.ceil(z0 / S) * S; z < z1; z += S) {
          const jx = x + (hash(x, z) - 0.5) * S * 0.6; const jz = z + (hash(z, x) - 0.5) * S * 0.6;
          if (hash(jx * 0.3, jz * 0.7) < 0.3 || !insidePoly(p, jx, jz) || out.length + here.length > 3000) continue;
          // 잎이 공원 밖으로 나가지 않게 가장자리에서 한 그루 너비만큼 안쪽에만
          if (!insidePoly(p, jx + TREE.r, jz) || !insidePoly(p, jx - TREE.r, jz) || !insidePoly(p, jx, jz + TREE.r) || !insidePoly(p, jx, jz - TREE.r)) continue;
          here.push({ x: jx, z: jz, turn: hash(jz, jx) * Math.PI * 2 });
        }
      }
      if (here.length >= TREE.grove) out.push(...here);
    });
    return out;
  }

  // ---------- 문 연 가게의 불 ----------
  // 바닥에 떨어지는 빛 웅덩이의 밝기. d: 가운데에서 가장자리까지 0~1. 가운데가 1이고 끝에서 부드럽게 0이 된다(굳은 테두리가 없다)
  function poolAt(d) {
    if (d >= 1) return 0;
    const edge = d < 0.6 ? 1 : 1 - ((d - 0.6) / 0.4) * ((d - 0.6) / 0.4) * (3 - (2 * (d - 0.6)) / 0.4);
    return Math.exp(-3.4 * d * d) * edge;
  }
  // 웅덩이의 크기(m): 벽을 따라 길게, 길 쪽으로 벽에서 조금 나와 보도와 차도에 걸친다
  const POOL = { along: 92, across: 60, out: 8 };
  // 가게 앞 통유리: 벽 위의 한 줄(t0~t1은 벽 길이의 비율). 문 자리 t를 가운데로, 길이는 많아야 SHOP m
  const SHOP = 16;
  function bandOn(L, t) {
    const m = Math.min(0.8, L * 0.12);
    const room = L - 2 * m;
    if (room < 1.5) return null;
    const len = Math.min(SHOP, room);
    const mid = clamp(t * L, m + len / 2, L - m - len / 2);
    return { t0: (mid - len / 2) / L, t1: (mid + len / 2) / L };
  }
  // 한 가게의 불의 세기. level: 그 가게의 불(0 꺼짐 ~ 1 켜짐), night: 밤의 정도(0 낮 ~ 1 밤). 낮에는 켜지 않는다
  function glowOf(level, night) {
    const k = clamp(level, 0, 1) * clamp(night, 0, 1);
    return { k, light: k * LAMP_POWER, pool: k * POOL_GAIN, glass: k, on: k > 0.002 };
  }
  const LAMP_POWER = 26;   // 문 앞 등의 세기(three.js 단위)
  const POOL_GAIN = 0.2;   // 바닥 웅덩이의 가운데 밝기(선형, 등의 색에 곱한다)

  // ---------- 장면 ----------
  // host: 지도 자리. data: 지도 자료. o: { allowSlow, onFail(reason) }. 실패하면 null을 돌려주고 o.onFail을 부른다
  function create(host, data, o) {
    const T = window.THREE;
    const flag = o.flag || '';
    const fail = (why) => { if (o.onFail) o.onFail(why); };
    const canvas = document.createElement('canvas');
    canvas.className = 'map-3d';
    canvas.setAttribute('aria-hidden', 'true');
    let gl = null;
    try { gl = T ? canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }) : null; } catch (e) { gl = null; }
    let gpu = '';
    if (gl) { const info = gl.getExtension('WEBGL_debug_renderer_info'); gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''; }
    const why = decide({ flag, three: !!T, webgl2: !!gl, renderer: gpu });
    if (why) { fail(why); return null; }
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true }); } catch (e) { fail('renderer'); return null; }
    const t0 = performance.now();
    const q = tier({ screenW: screen.width, screenH: screen.height, maxTexture: renderer.capabilities.maxTextureSize, dpr: window.devicePixelRatio || 1 });
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    host.prepend(canvas);

    const scene = new T.Scene();
    const camera = new T.Camera();
    camera.matrixAutoUpdate = false;
    camera.matrixWorldAutoUpdate = false;
    const world = new T.Group();
    scene.add(world);

    const B = { x0: data.w, x1: data.e, z0: data.n, z1: data.s };
    const AO = { x0: -900, z0: -900, size: 1800, px: q.name === 'high' ? 2048 : 1536 };
    const st = data.st || [];
    const blds = (data.bld || []).map((p) => {
      const a = area(p);
      const size = Math.abs(a);
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
      // 높이는 js/city.js와 같은 규칙(넓이로 정한 값, 실제 층수가 아니다)
      const floors = size < 45 ? 1 : Math.min(6, 2 + Math.floor(Math.sqrt(size) / 14) + Math.floor(hash(x0, y0) * 2));
      const station = size > 1500 && st.some((s) => insidePoly(p, s.x, s.y));
      return { p, a, size, x0, y0, x1, y1, floors, h: floors * FLOOR, station };
    });

    // 재질: 색은 단계마다 바뀐다
    const M = {
      ground: new T.MeshLambertMaterial(), walk: new T.MeshLambertMaterial(), road: new T.MeshLambertMaterial(), lane: new T.MeshLambertMaterial(),
      green: new T.MeshLambertMaterial(), water: new T.MeshLambertMaterial(), tree: new T.MeshLambertMaterial(),
      roof: new T.MeshLambertMaterial({ vertexColors: true }), wall: new T.MeshLambertMaterial({ vertexColors: true })
    };
    const TINT = { walk: null, lane: null, green: [0.94, 0.97, 0.9], water: [0.9, 0.94, 0.98], tree: [0.95, 0.98, 0.9] };

    function Builder(color) {
      let cap = 4096; let n = 0;
      let pos = new Float32Array(cap * 3); let nor = new Float32Array(cap * 3); let col = color ? new Float32Array(cap * 3) : null;
      function grow() {
        cap *= 2;
        const a = new Float32Array(cap * 3); a.set(pos); pos = a;
        const b = new Float32Array(cap * 3); b.set(nor); nor = b;
        if (col) { const c = new Float32Array(cap * 3); c.set(col); col = c; }
      }
      return {
        v(x, y, z, nx, ny, nz, r, g, b) {
          if (n >= cap) grow();
          const k = n * 3;
          pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
          if (col) { col[k] = r; col[k + 1] = g; col[k + 2] = b; }
          n += 1;
        },
        get count() { return n; },
        geometry(uv) {
          const geo = new T.BufferGeometry();
          geo.setAttribute('position', new T.BufferAttribute(pos.slice(0, n * 3), 3));
          geo.setAttribute('normal', new T.BufferAttribute(nor.slice(0, n * 3), 3));
          if (col) geo.setAttribute('color', new T.BufferAttribute(col.slice(0, n * 3), 3));
          if (uv) {
            const u = new Float32Array(n * 2);
            for (let i = 0; i < n; i += 1) { u[i * 2] = (pos[i * 3] - uv.x0) / uv.size; u[i * 2 + 1] = (pos[i * 3 + 2] - uv.z0) / uv.size; }
            geo.setAttribute('uv', new T.BufferAttribute(u, 2));
          }
          geo.computeBoundingSphere();
          return geo;
        }
      };
    }
    function flatTri(b, ax, az, bx, bz, cx, cz, y, c) {
      const cr = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      const r = c ? c[0] : 1; const g = c ? c[1] : 1; const bl = c ? c[2] : 1;
      if (cr > 0) { b.v(ax, y, az, 0, 1, 0, r, g, bl); b.v(cx, y, cz, 0, 1, 0, r, g, bl); b.v(bx, y, bz, 0, 1, 0, r, g, bl); } else { b.v(ax, y, az, 0, 1, 0, r, g, bl); b.v(bx, y, bz, 0, 1, 0, r, g, bl); b.v(cx, y, cz, 0, 1, 0, r, g, bl); }
    }
    function flatPoly(b, p, y, c) {
      const pts = [];
      for (let i = 0; i < p.length; i += 2) pts.push(new T.Vector2(p[i], p[i + 1]));
      if (pts.length > 3 && pts[0].equals(pts[pts.length - 1])) pts.pop();
      if (pts.length < 3) return;
      let tris;
      try { tris = T.ShapeUtils.triangulateShape(pts, []); } catch (e) { return; }
      tris.forEach((t) => flatTri(b, pts[t[0]].x, pts[t[0]].y, pts[t[1]].x, pts[t[1]].y, pts[t[2]].x, pts[t[2]].y, y, c));
    }
    function strip(b, p, half, y) {
      for (let i = 0; i + 3 < p.length; i += 2) {
        const x0 = p[i]; const z0 = p[i + 1]; const x1 = p[i + 2]; const z1 = p[i + 3];
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (len < 0.01) continue;
        const nx = (-(z1 - z0) / len) * half; const nz = ((x1 - x0) / len) * half;
        flatTri(b, x0 + nx, z0 + nz, x1 + nx, z1 + nz, x1 - nx, z1 - nz, y);
        flatTri(b, x0 + nx, z0 + nz, x1 - nx, z1 - nz, x0 - nx, z0 - nz, y);
      }
      const seg = half > 4 ? 14 : 8;
      for (let i = 0; i < p.length; i += 2) {
        const x = p[i]; const z = p[i + 1];
        for (let k = 0; k < seg; k += 1) {
          const a0 = (k / seg) * Math.PI * 2; const a1 = ((k + 1) / seg) * Math.PI * 2;
          flatTri(b, x, z, x + Math.cos(a0) * half, z + Math.sin(a0) * half, x + Math.cos(a1) * half, z + Math.sin(a1) * half, y);
        }
      }
    }
    function wallQuad(b, x0, z0, x1, z1, lo, hi, nx, nz, c0, c1) {
      const cross = (x1 - x0) * nz - (z1 - z0) * nx;
      const [p, r] = cross < 0 ? [[x1, z1], [x0, z0]] : [[x0, z0], [x1, z1]];
      b.v(p[0], lo, p[1], nx, 0, nz, c0[0], c0[1], c0[2]);
      b.v(r[0], lo, r[1], nx, 0, nz, c0[0], c0[1], c0[2]);
      b.v(r[0], hi, r[1], nx, 0, nz, c1[0], c1[1], c1[2]);
      b.v(p[0], lo, p[1], nx, 0, nz, c0[0], c0[1], c0[2]);
      b.v(r[0], hi, r[1], nx, 0, nz, c1[0], c1[1], c1[2]);
      b.v(p[0], hi, p[1], nx, 0, nz, c1[0], c1[1], c1[2]);
    }
    const addMesh = (geo, mat, cast, recv) => { const m = new T.Mesh(geo, mat); m.castShadow = !!cast; m.receiveShadow = recv !== false; world.add(m); return m; };

    // ----- 건물: 지붕과 벽을 따로 모은다(색이 다르다). 벽의 발치는 조금 어둡게 굽는다 -----
    const TILE = 320;
    const tileOf = (x, z) => Math.floor(x / TILE) + ',' + Math.floor(z / TILE);
    const roofs = new Map(); const walls = new Map();
    const get = (m, k) => { if (!m.has(k)) m.set(k, Builder(true)); return m.get(k); };
    blds.forEach((b) => {
      if (b.station) return;
      const key = tileOf((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
      const wb = get(walls, key); const rb = get(roofs, key);
      const v = 0.985 + hash(b.x0 * 0.37, b.y1 * 0.71) * 0.03;
      const foot = [v * 0.7, v * 0.7, v * 0.71]; const mid = [v * 0.97, v * 0.97, v * 0.97]; const top = [v, v, v];
      const band = 2.4;
      const p = b.p; const ccw = b.a > 0;
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length;
        const x0 = p[i]; const z0 = p[i + 1]; const x1 = p[j]; const z1 = p[j + 1];
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (len < 0.05) continue;
        let nx = (z1 - z0) / len; let nz = -(x1 - x0) / len;
        if (!ccw) { nx = -nx; nz = -nz; }
        wallQuad(wb, x0, z0, x1, z1, 0, Math.min(band, b.h), nx, nz, foot, b.h > band ? mid : top);
        if (b.h > band) wallQuad(wb, x0, z0, x1, z1, band, b.h, nx, nz, mid, top);
      }
      flatPoly(rb, p, b.h, top);
    });
    walls.forEach((b) => addMesh(b.geometry(), M.wall, true, true));
    roofs.forEach((b) => addMesh(b.geometry(), M.roof, true, true));

    // ----- 바닥: 판, 공원, 물, 보도, 차도 -----
    const groundMeshes = [];
    const addGround = (b, mat) => { const m = addMesh(b.geometry(AO), mat, false, true); groundMeshes.push(m); };
    { const b = Builder(false); flatTri(b, B.x0, B.z0, B.x1, B.z0, B.x1, B.z1, 0); flatTri(b, B.x0, B.z0, B.x1, B.z1, B.x0, B.z1, 0); addGround(b, M.ground); }
    { const b = Builder(false); (data.green || []).forEach((p) => flatPoly(b, p, 0.03)); addGround(b, M.green); }
    { const b = Builder(false); (data.water || []).forEach((p) => flatPoly(b, p, 0.05)); addGround(b, M.water); }
    const ROAD = { 1: 7.2, 2: 5.2, 3: 3.2, 4: 2.0 };
    const WALK = { 1: 3.0, 2: 2.6, 3: 1.4, 4: 0 };
    {
      const w = Builder(false); const r = Builder(false); const l = Builder(false);
      (data.roads || []).forEach((x) => { if (WALK[x.k]) strip(w, x.p, ROAD[x.k] + WALK[x.k], 0.07); });
      [4, 3, 2, 1].forEach((k) => (data.roads || []).filter((x) => x.k === k).forEach((x) => strip(k === 4 ? l : r, x.p, ROAD[k], 0.09 + (4 - k) * 0.004)));
      addGround(w, M.walk); addGround(l, M.lane); addGround(r, M.road);
    }

    // ----- 철길 고가와 역 -----
    {
      const wb = Builder(true); const rb = Builder(true);
      const one = [1, 1, 1]; const foot = [0.7, 0.7, 0.71];
      const TOP = 8.2; const BOT = 6.9; const HALF = 5.2;
      (data.rail || []).forEach((p) => {
        const n = p.length / 2; const L = []; const R = [];
        const nrm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
        for (let i = 0; i < n; i += 1) {
          const px = p[i * 2]; const pz = p[i * 2 + 1];
          const d0 = nrm(i > 0 ? [px - p[i * 2 - 2], pz - p[i * 2 - 1]] : [p[2] - p[0], p[3] - p[1]]);
          const d1 = nrm(i < n - 1 ? [p[i * 2 + 2] - px, p[i * 2 + 3] - pz] : d0);
          let tx = d0[0] + d1[0]; let tz = d0[1] + d1[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
          const mx = -tz; const mz = tx;
          const sc = Math.min(2.5, 1 / Math.max(0.2, mx * -d1[1] + mz * d1[0]));
          L.push([px + mx * HALF * sc, pz + mz * HALF * sc]); R.push([px - mx * HALF * sc, pz - mz * HALF * sc]);
        }
        for (let i = 0; i + 1 < n; i += 1) {
          const a = L[i]; const c = L[i + 1]; const d = R[i + 1]; const e = R[i];
          flatTri(rb, a[0], a[1], c[0], c[1], d[0], d[1], TOP, one); flatTri(rb, a[0], a[1], d[0], d[1], e[0], e[1], TOP, one);
          [[a, c], [e, d]].forEach(([u, v]) => {
            const len = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
            let nx = (v[1] - u[1]) / len; let nz = -(v[0] - u[0]) / len;
            const cx = (p[i * 2] + p[i * 2 + 2]) / 2; const cz = (p[i * 2 + 1] + p[i * 2 + 3]) / 2;
            if (((u[0] + v[0]) / 2 - cx) * nx + ((u[1] + v[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
            wallQuad(wb, u[0], u[1], v[0], v[1], BOT, TOP, nx, nz, one, one);
          });
        }
        let acc = 13;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const x0 = p[i]; const z0 = p[i + 1]; const x1 = p[i + 2]; const z1 = p[i + 3];
          const len = Math.hypot(x1 - x0, z1 - z0);
          while (acc < len) {
            const t = acc / len; const cx = x0 + (x1 - x0) * t; const cz = z0 + (z1 - z0) * t;
            const ux = (x1 - x0) / len; const uz = (z1 - z0) / len; const hw = 0.9; const hd = 3.2;
            const c4 = [[cx - ux * hw - uz * hd, cz - uz * hw + ux * hd], [cx + ux * hw - uz * hd, cz + uz * hw + ux * hd], [cx + ux * hw + uz * hd, cz + uz * hw - ux * hd], [cx - ux * hw + uz * hd, cz - uz * hw - ux * hd]];
            for (let k = 0; k < 4; k += 1) {
              const u = c4[k]; const v = c4[(k + 1) % 4]; const l2 = Math.hypot(v[0] - u[0], v[1] - u[1]);
              let nx = (v[1] - u[1]) / l2; let nz = -(v[0] - u[0]) / l2;
              if (((u[0] + v[0]) / 2 - cx) * nx + ((u[1] + v[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
              wallQuad(wb, u[0], u[1], v[0], v[1], 0, BOT, nx, nz, foot, one);
            }
            acc += 26;
          }
          acc -= len;
        }
      });
      blds.filter((b) => b.station).forEach((b) => {
        const p = b.p; const ccw = b.a > 0;
        for (let i = 0; i < p.length; i += 2) {
          const j = (i + 2) % p.length; const len = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]);
          if (len < 0.05) continue;
          let nx = (p[j + 1] - p[i + 1]) / len; let nz = -(p[j] - p[i]) / len;
          if (!ccw) { nx = -nx; nz = -nz; }
          wallQuad(wb, p[i], p[i + 1], p[j], p[j + 1], BOT - 0.4, 13.5, nx, nz, one, one);
        }
        flatPoly(rb, p, 13.5, one);
      });
      addMesh(wb.geometry(), M.wall, true, true);
      addMesh(rb.geometry(), M.roof, true, true);
    }

    // ----- 공원의 나무: 모형의 작은 나무(짧은 줄기 위의 둥근 잎). 크기는 하나, 땅에 서 있다. 공원 안에만 -----
    {
      const trees = treesIn(data.green || [], { x0: -1000, z0: -1000, x1: 1000, z1: 1000 });
      if (trees.length) {
        // 잎과 줄기를 한 도형으로 합쳐 한 번에 그린다
        const crown = new T.IcosahedronGeometry(TREE.r, 1);
        crown.scale(1, TREE.squash, 1);
        crown.translate(0, TREE.trunk + TREE.r * TREE.squash * 0.85, 0);
        const trunk = new T.CylinderGeometry(TREE.stem, TREE.stem, TREE.trunk + 0.4, 5, 1, true);
        trunk.translate(0, (TREE.trunk + 0.4) / 2, 0);
        // 이미 풀려 있는 도형(index가 없는 것)은 그대로 쓴다. toNonIndexed는 그때 경고를 남긴다
        const flat = (g) => (g.index ? g.toNonIndexed() : g);
        const both = [flat(crown), flat(trunk)];
        const b = Builder(false);
        both.forEach((g) => {
          const ps = g.attributes.position.array; const ns = g.attributes.normal.array;
          for (let i = 0; i < ps.length; i += 3) b.v(ps[i], ps[i + 1], ps[i + 2], ns[i], ns[i + 1], ns[i + 2]);
          g.dispose();
        });
        crown.dispose(); trunk.dispose();
        const inst = new T.InstancedMesh(b.geometry(), M.tree, trees.length);
        const m = new T.Matrix4();
        trees.forEach((t, i) => { m.makeRotationY(t.turn); m.setPosition(t.x, 0, t.z); inst.setMatrixAt(i, m); });
        inst.castShadow = true; inst.receiveShadow = true;
        world.add(inst);
      }
    }

    // ----- 건물이 바닥에 닿는 곳의 그늘(하늘빛만 가린다) -----
    {
      const cv = document.createElement('canvas');
      cv.width = cv.height = AO.px;
      const c = cv.getContext('2d');
      c.fillStyle = '#fff'; c.fillRect(0, 0, AO.px, AO.px);
      const k = AO.px / AO.size;
      c.setTransform(k, 0, 0, k, -AO.x0 * k, -AO.z0 * k);
      c.lineJoin = 'round';
      const near = blds.filter((b) => !b.station && b.x1 > AO.x0 && b.x0 < AO.x0 + AO.size && b.y1 > AO.z0 && b.y0 < AO.z0 + AO.size);
      const path = (b) => { c.beginPath(); for (let i = 0; i < b.p.length; i += 2) { if (i) c.lineTo(b.p[i], b.p[i + 1]); else c.moveTo(b.p[i], b.p[i + 1]); } c.closePath(); };
      [[1.0, 0.035], [0.6, 0.05], [0.3, 0.07], [0.12, 0.09]].forEach(([f, a]) => {
        c.strokeStyle = 'rgba(0,0,0,' + a + ')';
        near.forEach((b) => { c.lineWidth = Math.max(0.8, Math.min(9, b.h * f * 0.5)) * 2; path(b); c.stroke(); });
      });
      c.fillStyle = 'rgba(0,0,0,0.5)';
      near.forEach((b) => { path(b); c.fill(); });
      c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 14;
      (data.rail || []).forEach((p) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) { if (i) c.lineTo(p[i], p[i + 1]); else c.moveTo(p[i], p[i + 1]); } c.stroke(); });
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(0, 0, AO.px, AO.px);
      const tex = new T.CanvasTexture(cv);
      tex.flipY = false; tex.colorSpace = T.LinearSRGBColorSpace; tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
      groundMeshes.forEach((g) => { g.material.aoMap = tex; g.material.aoMapIntensity = 1; g.material.needsUpdate = true; });
    }

    // ----- 문 연 가게의 불: 문 앞의 따뜻한 빛, 보도에 떨어지는 웅덩이, 그 가게 건물의 창 -----
    const LAMP = linHex('#FFB15A');
    const GLASS = new T.Color().setRGB(...linHex('#FFC27A'));
    const poolTex = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      const c = cv.getContext('2d');
      const img = c.createImageData(128, 128);
      for (let y = 0; y < 128; y += 1) {
        for (let x = 0; x < 128; x += 1) {
          const d = Math.hypot(x - 63.5, y - 63.5) / 64;
          // 가운데에서 부드럽게 줄어 끝에서 0이 된다(poolAt). 띠가 지지 않게 조금 흩는다
          let v = poolAt(d);
          v = Math.max(0, v + (v > 0 ? (hash(x, y) - 0.5) / 255 : 0));
          const i = (y * 128 + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 255);
          img.data[i + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
      const t = new T.CanvasTexture(cv);
      t.colorSpace = T.LinearSRGBColorSpace;
      return t;
    })();
    const poolGeo = (() => { const b = Builder(false); flatTri(b, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, 0); flatTri(b, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0); return b.geometry({ x0: -0.5, z0: -0.5, size: 1 }); })();
    const SLOTS = 8;
    const slots = [];
    for (let i = 0; i < SLOTS; i += 1) {
      const light = new T.PointLight(new T.Color().setRGB(...LAMP), 0, 40, 1.4);
      light.position.set(0, -50, 0);
      scene.add(light);
      const pool = new T.Mesh(poolGeo, new T.MeshBasicMaterial({ map: poolTex, color: new T.Color(0, 0, 0), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
      pool.renderOrder = 1; pool.visible = false;
      world.add(pool);
      slots.push({ key: '', light, pool, glass: null, from: 0, to: 0, t0: 0, delay: 0 });
    }
    // 가게 자리에서 가장 가까운 건물의 벽(길을 보는 쪽)
    function wallNear(x, y, building) {
      let best = null;
      blds.forEach((b) => {
        if ((building && building !== b.p) || b.station || b.size < 30 || b.x1 < x - 35 || b.x0 > x + 35 || b.y1 < y - 35 || b.y0 > y + 35) return;
        const p = b.p;
        for (let i = 0; i < p.length; i += 2) {
          const j = (i + 2) % p.length;
          const vx = p[j] - p[i]; const vz = p[j + 1] - p[i + 1]; const l2 = vx * vx + vz * vz;
          if (l2 < 9) continue;
          const t = clamp(((x - p[i]) * vx + (y - p[i + 1]) * vz) / l2, 0, 1);
          const qx = p[i] + vx * t; const qz = p[i + 1] + vz * t;
          const d = Math.hypot(qx - x, qz - y);
          let nx = vz / Math.sqrt(l2); let nz = -vx / Math.sqrt(l2);
          if (!(b.a > 0)) { nx = -nx; nz = -nz; }
          const facing = (x - qx) * nx + (y - qz) * nz;
          // 화면에서 보이는 벽(남쪽을 보는 벽)을 고른다. 보이지 않는 벽은 조금 미룬다(그래도 문에서 먼 길 건너편 벽보다는 문 앞의 벽)
          const cost = d + (facing < -0.001 ? 40 : 0) + (nz < 0.15 ? 12 : 0);
          if (!best || cost < best.cost) best = { cost, b, i, t, qx, qz, nx, nz, len: Math.sqrt(l2) };
        }
      });
      return best;
    }
    // 그 가게의 가게 앞: 길을 보는 벽의 1층에 이어진 통유리 한 줄. 위층에는 흐린 창 두 개까지만
    function glassFor(w) {
      const g = Builder(true);
      const b = w.b; const bp = b.p; const off = 0.06;
      const i = w.i; const j = (i + 2) % bp.length;
      const L = w.len;
      const span = bandOn(L, w.t);
      if (!span) return null;
      const ex = (bp[j] - bp[i]) / L; const ez = (bp[j + 1] - bp[i + 1]) / L;
      const at = (t) => [bp[i] + ex * L * t + w.nx * off, bp[i + 1] + ez * L * t + w.nz * off];
      const [ax, az] = at(span.t0); const [cx, cz] = at(span.t1);
      // 아래가 조금 더 밝다(안의 불이 바닥 가까이에 있다)
      wallQuad(g, ax, az, cx, cz, 0.3, Math.min(2.9, b.h - 0.3), w.nx, w.nz, [1, 1, 1], [0.86, 0.8, 0.74]);
      if (b.floors > 1) {
        const dim = [0.34, 0.3, 0.26];
        [0.3, 0.62].forEach((f, k) => {
          if (hash(bp[i] + k * 3.1, bp[i + 1] + 7.7) < 0.3) return;
          const t0 = lerp(span.t0, span.t1, f - 0.08); const t1 = lerp(span.t0, span.t1, f + 0.08);
          const [px, pz] = at(t0); const [qx, qz] = at(t1);
          wallQuad(g, px, pz, qx, qz, FLOOR + 1.0, FLOOR + 2.3, w.nx, w.nz, dim, dim);
        });
      }
      const mesh = new T.Mesh(g.geometry(), new T.MeshBasicMaterial({ color: GLASS, vertexColors: true, transparent: true, opacity: 0, depthWrite: false }));
      mesh.renderOrder = 2;
      return mesh;
    }
    function place(slot, at) {
      slot.key = at.x.toFixed(1) + ',' + at.y.toFixed(1);
      if (slot.glass) { world.remove(slot.glass); slot.glass.geometry.dispose(); slot.glass.material.dispose(); slot.glass = null; }
      const w = wallNear(at.x, at.y, at.building);
      const nx = w ? w.nx : 0; const nz = w ? w.nz : 1;
      const lx = w ? w.qx + nx * 3 : at.x; const lz = w ? w.qz + nz * 3 : at.y;
      slot.light.position.set(lx, 4.2, lz);
      // 웅덩이는 벽을 따라 길게 눕힌다. 벽의 방향은 (-nz, nx)
      slot.pool.position.set((w ? w.qx : at.x) + nx * POOL.out, 0.2, (w ? w.qz : at.y) + nz * POOL.out);
      slot.pool.rotation.set(0, Math.atan2(-nx, -nz), 0);
      slot.pool.scale.set(POOL.along, 1, POOL.across);
      if (w) { slot.glass = glassFor(w); if (slot.glass) world.add(slot.glass); }
    }

    // ---------- 시계, 빛, 불 ----------
    const solved = {};
    Object.keys(LIGHT).forEach((k) => { solved[k] = solve(k); });
    let step = 'day16';
    let current = solved.day16;
    let trans = null;
    let reduced = false;
    function paramsAt(t) {
      if (!trans) return current;
      const k = clamp((t - trans.t0) / trans.ms, 0, 1);
      if (k >= 1) { current = trans.to; trans = null; return current; }
      return mixSolved(trans.from, trans.to, easeLight(k));
    }
    const level = (s, t) => { const k = clamp((t - s.t0 - s.delay) / LAMP_MS, 0, 1); return lerp(s.from, s.to, k); };

    const hemi = new T.HemisphereLight(0xffffff, 0xffffff, 1);
    scene.add(hemi);
    const sun = new T.DirectionalLight(0xffffff, 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.6;
    sun.shadow.radius = 4;
    sun.shadow.blurSamples = 12;
    scene.add(sun); scene.add(sun.target);
    const col = (c, v, k) => c.setRGB(v[0] * k, v[1] * k, v[2] * k);

    function apply(p) {
      // three.js의 Lambert는 빛을 π로 나눈다
      const K = Math.PI;
      col(hemi.color, p.sky, K); col(hemi.groundColor, p.bounce, K); hemi.intensity = 1;
      col(sun.color, p.sun, K); sun.intensity = Math.max(...p.sun) > 0.001 ? 1 : 0;
      sun.castShadow = sun.intensity > 0;
      const m = p.mat;
      col(M.ground.color, m.ground, 1); col(M.road.color, m.road, 1); col(M.roof.color, m.roof, 1); col(M.wall.color, m.wall, 1);
      col(M.walk.color, m.ground.map((v, i) => lerp(v, m.road[i], 0.4)), 1);
      col(M.lane.color, m.ground.map((v, i) => lerp(v, m.road[i], 0.7)), 1);
      ['green', 'water', 'tree'].forEach((k) => col(M[k].color, m.ground.map((v, i) => v * TINT[k][i]), 1));
    }

    // ---------- 카메라: map.js의 {x, y, s}와 화면 가운데 ----------
    let W = 1; let H = 1; let dpr = 1;
    function size(w, h) {
      const d = q.dpr;
      if (w === W && h === H && d === dpr) return;
      W = w; H = h; dpr = d;
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      shadowBox = null;
    }
    function applyCamera(c, m) {
      const sx = (2 * c.s) / W; const sy = (2 * c.s) / H;
      camera.projectionMatrix.set(
        sx, 0, 0, -sx * c.x + (2 * m.x) / W - 1,
        0, sy * UP, -sy, sy * c.y + 1 - (2 * m.y) / H,
        0, -1 / DEPTH, -UP / DEPTH, (UP * c.y) / DEPTH,
        0, 0, 0, 1
      );
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    let shadowBox = null; let lastSun = '';
    const HMAX = 22;
    function fitShadow(c, m, p) {
      if (!sun.castShadow) return;
      const x0 = c.x - m.x / c.s; const x1 = c.x + (W - m.x) / c.s;
      const z0 = c.y - m.y / c.s; const z1 = c.y + (H - m.y) / c.s + UP * HMAX;
      const key = p.az.toFixed(1) + ',' + p.el.toFixed(1);
      const inside = shadowBox && x0 >= shadowBox.x0 && x1 <= shadowBox.x1 && z0 >= shadowBox.z0 && z1 <= shadowBox.z1 && (x1 - x0) > (shadowBox.x1 - shadowBox.x0) * 0.6;
      if (inside && key === lastSun) return;
      const mx = (x1 - x0) * 0.14; const mz = (z1 - z0) * 0.14;
      shadowBox = { x0: x0 - mx, x1: x1 + mx, z0: z0 - mz, z1: z1 + mz };
      lastSun = key;
      const d = sunDir(p.az, Math.max(4, p.el));
      const cx = (shadowBox.x0 + shadowBox.x1) / 2; const cz = (shadowBox.z0 + shadowBox.z1) / 2;
      sun.target.position.set(cx, 0, cz);
      sun.position.set(cx + d[0] * 1500, d[1] * 1500, cz + d[2] * 1500);
      sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
      const reach = Math.min(200, HMAX / Math.tan((Math.max(4, p.el) * Math.PI) / 180));
      const hl = Math.hypot(d[0], d[2]) || 1;
      const hx = (d[0] / hl) * reach; const hz = (d[2] / hl) * reach;
      const pts = [];
      [[shadowBox.x0, shadowBox.z0], [shadowBox.x1, shadowBox.z0], [shadowBox.x1, shadowBox.z1], [shadowBox.x0, shadowBox.z1]].forEach(([x, z]) => {
        pts.push(new T.Vector3(x, 0, z), new T.Vector3(x, HMAX, z), new T.Vector3(x + hx, 0, z + hz), new T.Vector3(x + hx, HMAX, z + hz));
      });
      const look = new T.Matrix4().lookAt(sun.position, sun.target.position, new T.Vector3(0, 1, 0));
      const lv = new T.Matrix4().makeBasis(new T.Vector3().setFromMatrixColumn(look, 0), new T.Vector3().setFromMatrixColumn(look, 1), new T.Vector3().setFromMatrixColumn(look, 2));
      lv.setPosition(sun.position);
      const inv = lv.clone().invert();
      let a0 = Infinity; let a1 = -Infinity; let b0 = Infinity; let b1 = -Infinity; let d0 = Infinity; let d1 = -Infinity;
      pts.forEach((v) => { v.applyMatrix4(inv); a0 = Math.min(a0, v.x); a1 = Math.max(a1, v.x); b0 = Math.min(b0, v.y); b1 = Math.max(b1, v.y); d0 = Math.min(d0, -v.z); d1 = Math.max(d1, -v.z); });
      const texel = Math.max(a1 - a0, b1 - b0) / q.shadow;
      a0 = Math.floor(a0 / texel) * texel; b0 = Math.floor(b0 / texel) * texel; a1 = Math.ceil(a1 / texel) * texel; b1 = Math.ceil(b1 / texel) * texel;
      const sc = sun.shadow.camera;
      sc.left = a0; sc.right = a1; sc.bottom = b0; sc.top = b1; sc.near = Math.max(1, d0 - 50); sc.far = d1 + 50;
      sc.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
      // 그늘이 너무 흐리면 가장자리가 번지므로 넓은 화면에서만 부드럽게 한다
      sun.shadow.radius = clamp(3 / Math.max(0.05, texel * 4), 2, 6);
    }

    // ---------- 그리기 ----------
    const times = [];
    let last = 0;
    let lost = false;
    const api = {
      canvas, gpu, tier: q.name, busy: false, firstFrame: 0, build: Math.round(performance.now() - t0),
      // name: LIGHT의 이름. ms를 주지 않으면 1200ms
      step(name, ms) {
        if (!solved[name] || name === step) return;
        const t = performance.now();
        const from = paramsAt(t);
        step = name;
        const dur = reduced ? 0 : ms === undefined ? LIGHT_MS : ms;
        if (!dur) { current = solved[name]; trans = null; } else trans = { from, to: solved[name], t0: t, ms: dur };
        shadowBox = null;
      },
      get light() { return step; },
      reduce(v) { reduced = !!v; },
      // 문 연 가게 자리 [{x, y}]. 새로 켜지는 가게는 80ms씩 차례로 300ms 동안 켜진다
      lamps(list) {
        const t = performance.now();
        const keys = list.map((a) => a.x.toFixed(1) + ',' + a.y.toFixed(1));
        slots.forEach((s) => { if (s.key && keys.indexOf(s.key) < 0 && s.to !== 0) { s.from = level(s, t); s.to = 0; s.t0 = t; s.delay = 0; } });
        let n = 0;
        list.forEach((a, i) => {
          let s = slots.find((x) => x.key === keys[i]);
          if (!s) { s = slots.find((x) => x.to === 0 && level(x, t) === 0); if (!s) return; place(s, a); s.from = 0; s.to = 0; }
          if (s.to === 1) return;
          s.from = level(s, t); s.to = 1; s.t0 = t; s.delay = reduced ? 0 : n * LAMP_GAP; n += 1;
          if (reduced) { s.from = 1; }
        });
      },
      // c: {x, y, s}, m: 화면 가운데 {x, y}, w, h: 지도 크기(px)
      draw(c, m, w, h) {
        if (lost) return;
        const t = performance.now();
        size(w, h);
        const p = paramsAt(t);
        apply(p);
        applyCamera(c, m);
        fitShadow(c, m, p);
        let busy = !!trans;
        slots.forEach((s) => {
          const lv = level(s, t);
          if (lv !== s.to) busy = true;
          const g = glowOf(s.key ? lv : 0, p.night);
          s.light.intensity = g.light;
          s.pool.visible = g.on;
          s.pool.material.color.setRGB(LAMP[0] * g.pool, LAMP[1] * g.pool, LAMP[2] * g.pool);
          if (s.glass) { s.glass.visible = g.on; s.glass.material.opacity = g.glass; }
        });
        renderer.render(scene, camera);
        const now = performance.now();
        if (!api.firstFrame) { api.firstFrame = Math.round(now); mark('map3d-first-frame'); }
        if (last && now - last < 200) { times.push(now - last); if (times.length > 40) times.shift(); }
        last = now;
        if (!o.allowSlow && tooSlow(times)) { lost = true; fail('slow'); }
        api.busy = busy;
        return busy;
      },
      // 움직임이 멈추면 시간 재기를 끊는다(가만히 있던 시간을 느린 장으로 세지 않는다)
      rest() { last = 0; },
      dispose() {
        lost = true;
        try { renderer.dispose(); } catch (e) { /* 그대로 둔다 */ }
        canvas.remove();
      }
    };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!lost) { lost = true; fail('context-lost'); } });
    apply(current);
    mark('map3d-built');
    return api;
  }

  // 시작에 걸린 시간을 performance.mark로 남긴다(탐색 시작에서 잰다)
  function mark(name) { try { if (typeof performance !== 'undefined' && performance.mark) performance.mark(name); } catch (e) { /* 재지 못해도 그린다 */ } }

  A.scene3d = { LIGHT, PHASE, lightOf, decide, tooSlow, tier, solve, bezier, LIGHT_MS, LAMP_GAP, LAMP_MS, TREE, treesIn, poolAt, POOL, bandOn, SHOP, glowOf, create };
  if (typeof module !== 'undefined') module.exports = A.scene3d;
})(globalThis.Alley = globalThis.Alley || {});
