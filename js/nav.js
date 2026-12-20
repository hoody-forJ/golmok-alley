// 성수동 실제 도로(data/map/seongsu.js) 기반 도보 길안내 엔진
// - OSM 도로 폴리라인 교차점/분기점을 자동 분할해 보행자 그래프를 만든다
// - A* 최단 도보 경로 탐색 + 한국어 턴바이턴 안내 생성
// - 20시 30분 점등 가게들을 최단 도보 순서로 잇는 야간 점등 코스 계산
// - 경로 위를 부드럽게 따라 걷는 시뮬레이터(Walker) 제공
(function (A) {
  'use strict';

  const WALK_MPM = 67; // 1분 도보 거리(m), js/way.js · js/place.js와 동일
  const MOTORWAYS = ['강변북로', '내부순환로', '동부간선로', '올림픽대로', '분당수서로'];
  const CELL = 40;     // 공간 해시 격자 크기(m)
  const MERGE_D = 2.5; // 근접 교차점 병합 거리(m)
  const TJUNC_D = 4.0; // T자 분기점 스냅 거리(m)

  const hypot = Math.hypot;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function isMotorway(road) {
    if (!road || !road.p || road.p.length < 4) return true;
    if (road.k === 1 && road.n) {
      for (let i = 0; i < MOTORWAYS.length; i += 1) {
        if (road.n.indexOf(MOTORWAYS[i]) >= 0) return true;
      }
    }
    return false;
  }

  // 점 (px, py)를 선분 (ax, ay)-(bx, by)에 정사영
  function projectOnSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return { x: ax, y: ay, t: 0, d: hypot(px - ax, py - ay) };
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
    const x = ax + dx * t;
    const y = ay + dy * t;
    return { x, y, t, d: hypot(px - x, py - y) };
  }

  // 두 선분의 교차점 파라미터 (t1, t2) 계산. 평행이면 null
  function segIntersect(a1x, a1y, a2x, a2y, b1x, b1y, b2x, b2y) {
    const d1x = a2x - a1x, d1y = a2y - a1y;
    const d2x = b2x - b1x, d2y = b2y - b1y;
    const denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-6) return null;
    const rx = b1x - a1x, ry = b1y - a1y;
    const t1 = (rx * d2y - ry * d2x) / denom;
    const t2 = (rx * d1y - ry * d1x) / denom;
    if (t1 >= -0.001 && t1 <= 1.001 && t2 >= -0.001 && t2 <= 1.001) {
      return { t1: clamp(t1, 0, 1), t2: clamp(t2, 0, 1), x: a1x + d1x * clamp(t1, 0, 1), y: a1y + d1y * clamp(t1, 0, 1) };
    }
    return null;
  }

  // ---------- 보행자 도로 그래프 구축 (지연 생성 + 캐시) ----------
  let cachedMap = null;
  let cachedGraph = null;

  function buildGraph(mapData) {
    const roads = (mapData && mapData.roads) || [];
    const segs = [];
    const grid = new Map();

    function addToGrid(idx, x0, y0, x1, y1) {
      const gx0 = Math.floor((Math.min(x0, x1) - TJUNC_D) / CELL);
      const gx1 = Math.floor((Math.max(x0, x1) + TJUNC_D) / CELL);
      const gy0 = Math.floor((Math.min(y0, y1) - TJUNC_D) / CELL);
      const gy1 = Math.floor((Math.max(y0, y1) + TJUNC_D) / CELL);
      for (let gx = gx0; gx <= gx1; gx += 1) {
        for (let gy = gy0; gy <= gy1; gy += 1) {
          const k = gx + ',' + gy;
          let list = grid.get(k);
          if (!list) { list = []; grid.set(k, list); }
          list.push(idx);
        }
      }
    }

    for (let rIdx = 0; rIdx < roads.length; rIdx += 1) {
      const r = roads[rIdx];
      if (isMotorway(r)) continue;
      const p = r.p;
      const k = r.k || 3;
      const name = r.n || '';
      // 큰 간선도로(k=1)는 횡단이 불편하므로 소폭 가중치, 생활 골목·이면도로(k=2,3,4)는 1.0
      const weight = k === 1 ? 1.18 : 1.0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3];
        if (hypot(x1 - x0, y1 - y0) < 0.5) continue;
        const idx = segs.length;
        segs.push({ rIdx, x0, y0, x1, y1, k, name, weight, splits: [0, 1] });
        addToGrid(idx, x0, y0, x1, y1);
      }
    }

    // 교차점 및 T자 분기점 검출 (인접 셀 쌍만 검사해 빠르게 처리)
    const seenPairs = new Set();
    grid.forEach((list) => {
      const n = list.length;
      if (n < 2) return;
      for (let i = 0; i < n; i += 1) {
        const ia = list[i];
        const a = segs[ia];
        for (let j = i + 1; j < n; j += 1) {
          const ib = list[j];
          const b = segs[ib];
          if (a.rIdx === b.rIdx) continue;
          const pk = ia < ib ? ia * 65536 + ib : ib * 65536 + ia;
          if (seenPairs.has(pk)) continue;
          seenPairs.add(pk);
          // AABB 빠른 거름
          if (Math.max(a.x0, a.x1) + TJUNC_D < Math.min(b.x0, b.x1) ||
              Math.max(b.x0, b.x1) + TJUNC_D < Math.min(a.x0, a.x1) ||
              Math.max(a.y0, a.y1) + TJUNC_D < Math.min(b.y0, b.y1) ||
              Math.max(b.y0, b.y1) + TJUNC_D < Math.min(a.y0, a.y1)) continue;

          const hit = segIntersect(a.x0, a.y0, a.x1, a.y1, b.x0, b.y0, b.x1, b.y1);
          if (hit) {
            if (hit.t1 > 0.01 && hit.t1 < 0.99) a.splits.push(hit.t1);
            if (hit.t2 > 0.01 && hit.t2 < 0.99) b.splits.push(hit.t2);
            continue;
          }
          // T자 끝점 근접 스냅
          const pA0 = projectOnSeg(a.x0, a.y0, b.x0, b.y0, b.x1, b.y1);
          if (pA0.d <= TJUNC_D && pA0.t > 0.01 && pA0.t < 0.99) b.splits.push(pA0.t);
          const pA1 = projectOnSeg(a.x1, a.y1, b.x0, b.y0, b.x1, b.y1);
          if (pA1.d <= TJUNC_D && pA1.t > 0.01 && pA1.t < 0.99) b.splits.push(pA1.t);
          const pB0 = projectOnSeg(b.x0, b.y0, a.x0, a.y0, a.x1, a.y1);
          if (pB0.d <= TJUNC_D && pB0.t > 0.01 && pB0.t < 0.99) a.splits.push(pB0.t);
          const pB1 = projectOnSeg(b.x1, b.y1, a.x0, a.y0, a.x1, a.y1);
          if (pB1.d <= TJUNC_D && pB1.t > 0.01 && pB1.t < 0.99) a.splits.push(pB1.t);
        }
      }
    });

    // 근접 좌표 병합 노드 테이블
    const nodes = [];
    const nodeGrid = new Map();
    const CELL_N = 8;

    function getNode(x, y) {
      const gx = Math.floor(x / CELL_N);
      const gy = Math.floor(y / CELL_N);
      let bestId = -1;
      let bestD = MERGE_D;
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          const bucket = nodeGrid.get((gx + dx) + ',' + (gy + dy));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i += 1) {
            const id = bucket[i];
            const d = hypot(nodes[id].x - x, nodes[id].y - y);
            if (d < bestD) { bestD = d; bestId = id; }
          }
        }
      }
      if (bestId >= 0) return bestId;
      const id = nodes.length;
      nodes.push({ id, x, y, edges: [] });
      const key = gx + ',' + gy;
      let bucket = nodeGrid.get(key);
      if (!bucket) { bucket = []; nodeGrid.set(key, bucket); }
      bucket.push(id);
      return id;
    }

    // 분할된 선분들을 무방향 그래프 간선으로 추가
    const edgeList = [];
    const edgeGrid = new Map();
    function addEdgeToGrid(eIdx, x0, y0, x1, y1) {
      const gx0 = Math.floor(Math.min(x0, x1) / CELL);
      const gx1 = Math.floor(Math.max(x0, x1) / CELL);
      const gy0 = Math.floor(Math.min(y0, y1) / CELL);
      const gy1 = Math.floor(Math.max(y0, y1) / CELL);
      for (let gx = gx0; gx <= gx1; gx += 1) {
        for (let gy = gy0; gy <= gy1; gy += 1) {
          const k = gx + ',' + gy;
          let list = edgeGrid.get(k);
          if (!list) { list = []; edgeGrid.set(k, list); }
          list.push(eIdx);
        }
      }
    }

    for (let i = 0; i < segs.length; i += 1) {
      const s = segs[i];
      s.splits.sort((a, b) => a - b);
      let prevT = s.splits[0];
      let prevId = getNode(s.x0 + (s.x1 - s.x0) * prevT, s.y0 + (s.y1 - s.y0) * prevT);
      for (let j = 1; j < s.splits.length; j += 1) {
        const t = s.splits[j];
        if (t - prevT < 0.002) continue;
        const x = s.x0 + (s.x1 - s.x0) * t;
        const y = s.y0 + (s.y1 - s.y0) * t;
        const curId = getNode(x, y);
        if (curId !== prevId) {
          const len = hypot(nodes[curId].x - nodes[prevId].x, nodes[curId].y - nodes[prevId].y);
          if (len > 0.2) {
            const cost = len * s.weight;
            const eIdx = edgeList.length;
            edgeList.push({ a: prevId, b: curId, len, cost, name: s.name, k: s.k });
            nodes[prevId].edges.push({ to: curId, len, cost, name: s.name, k: s.k });
            nodes[curId].edges.push({ to: prevId, len, cost, name: s.name, k: s.k });
            addEdgeToGrid(eIdx, nodes[prevId].x, nodes[prevId].y, nodes[curId].x, nodes[curId].y);
          }
        }
        prevT = t;
        prevId = curId;
      }
    }

    // 끊어진 소규모 도로 조각을 가장 가까운 메인 도로와 12m 이내에서 보행 연결
    const comp = new Int32Array(nodes.length).fill(-1);
    let compCount = 0;
    const compSize = [];
    for (let i = 0; i < nodes.length; i += 1) {
      if (comp[i] !== -1) continue;
      const cid = compCount++;
      const q = [i];
      comp[i] = cid;
      let head = 0;
      while (head < q.length) {
        const u = q[head++];
        const es = nodes[u].edges;
        for (let j = 0; j < es.length; j += 1) {
          const v = es[j].to;
          if (comp[v] === -1) { comp[v] = cid; q.push(v); }
        }
      }
      compSize.push(q.length);
    }
    let mainComp = 0;
    for (let c = 1; c < compCount; c += 1) {
      if (compSize[c] > compSize[mainComp]) mainComp = c;
    }
    // 비-메인 컴포넌트의 각 노드를 15m 이내의 다른 컴포넌트 노드와 연결 시도
    for (let i = 0; i < nodes.length; i += 1) {
      if (comp[i] === mainComp) continue;
      const gx = Math.floor(nodes[i].x / CELL_N);
      const gy = Math.floor(nodes[i].y / CELL_N);
      let bestId = -1;
      let bestD = 16;
      for (let dx = -2; dx <= 2; dx += 1) {
        for (let dy = -2; dy <= 2; dy += 1) {
          const bucket = nodeGrid.get((gx + dx) + ',' + (gy + dy));
          if (!bucket) continue;
          for (let j = 0; j < bucket.length; j += 1) {
            const cand = bucket[j];
            if (comp[cand] !== mainComp) continue;
            const d = hypot(nodes[cand].x - nodes[i].x, nodes[cand].y - nodes[i].y);
            if (d < bestD) { bestD = d; bestId = cand; }
          }
        }
      }
      if (bestId >= 0) {
        const cost = bestD * 1.25;
        nodes[i].edges.push({ to: bestId, len: bestD, cost, name: '', k: 4 });
        nodes[bestId].edges.push({ to: i, len: bestD, cost, name: '', k: 4 });
      }
    }

    return { nodes, edgeList, edgeGrid, mainComp, comp };
  }

  function getGraph(mapData) {
    const data = mapData || (A.maps && A.maps.seongsu) || null;
    if (!data || !data.roads || !data.roads.length) return null;
    if (data !== cachedMap || !cachedGraph) {
      cachedMap = data;
      cachedGraph = buildGraph(data);
    }
    return cachedGraph;
  }

  // 임의 좌표 (x, y)에서 가장 가까운 보행 도로 선분 위의 투영점 찾기
  function snapToRoad(graph, x, y) {
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(y / CELL);
    let best = null;
    for (let ring = 1; ring <= 4; ring += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        for (let dy = -ring; dy <= ring; dy += 1) {
          if (ring > 1 && Math.abs(dx) < ring && Math.abs(dy) < ring) continue;
          const bucket = graph.edgeGrid.get((gx + dx) + ',' + (gy + dy));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i += 1) {
            const e = graph.edgeList[bucket[i]];
            const na = graph.nodes[e.a];
            const nb = graph.nodes[e.b];
            const p = projectOnSeg(x, y, na.x, na.y, nb.x, nb.y);
            if (!best || p.d < best.d) {
              best = { x: p.x, y: p.y, t: p.t, d: p.d, edge: e };
            }
          }
        }
      }
      if (best && best.d <= ring * CELL * 0.85) break;
    }
    return best;
  }

  // 최소 힙 (A* 우선순위 큐)
  function MinHeap() {
    this.a = [];
  }
  MinHeap.prototype.push = function (id, f) {
    const a = this.a;
    a.push({ id, f });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      const tmp = a[p]; a[p] = a[i]; a[i] = tmp;
      i = p;
    }
  };
  MinHeap.prototype.pop = function () {
    const a = this.a;
    if (!a.length) return null;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        let l = (i << 1) + 1;
        let r = l + 1;
        let sm = i;
        if (l < n && a[l].f < a[sm].f) sm = l;
        if (r < n && a[r].f < a[sm].f) sm = r;
        if (sm === i) break;
        const tmp = a[sm]; a[sm] = a[i]; a[i] = tmp;
        i = sm;
      }
    }
    return top;
  };

  // ---------- A* 최단 도보 경로 탐색 ----------
  function findPath(from, to, opts) {
    const o = opts || {};
    const straightD = hypot(to.x - from.x, to.y - from.y);
    const fallback = () => {
      const m = Math.max(5, Math.round(straightD / 5) * 5);
      const pts = [{ x: from.x, y: from.y }, { x: to.x, y: to.y }];
      return {
        kind: 'straight',
        points: pts,
        metres: m,
        exactMetres: straightD,
        minutes: Math.max(1, Math.round(m / WALK_MPM)),
        steps: buildSteps(pts, [''], o.fromName, o.toName, m)
      };
    };

    if (straightD < 12) return fallback();
    const graph = getGraph(o.mapData);
    if (!graph) return fallback();

    const sSnap = snapToRoad(graph, from.x, from.y);
    const eSnap = snapToRoad(graph, to.x, to.y);
    if (!sSnap || !eSnap || sSnap.d > 140 || eSnap.d > 140) return fallback();

    // 같은 도로 선분 위에 있으면 바로 연결
    if (sSnap.edge === eSnap.edge) {
      const pts = [{ x: from.x, y: from.y }];
      if (sSnap.d > 2) pts.push({ x: sSnap.x, y: sSnap.y });
      if (eSnap.d > 2) pts.push({ x: eSnap.x, y: eSnap.y });
      pts.push({ x: to.x, y: to.y });
      const exact = polylineLength(pts);
      const m = Math.max(5, Math.round(exact / 5) * 5);
      const names = pts.slice(1).map(() => sSnap.edge.name || '');
      return {
        kind: 'street',
        points: pts,
        metres: m,
        exactMetres: exact,
        minutes: Math.max(1, Math.round(m / WALK_MPM)),
        steps: buildSteps(pts, names, o.fromName, o.toName, m)
      };
    }

    const N = graph.nodes.length;
    const START_ID = N;
    const END_ID = N + 1;

    // 가상 시작·도착 노드의 간선 구성
    const sA = graph.nodes[sSnap.edge.a], sB = graph.nodes[sSnap.edge.b];
    const eA = graph.nodes[eSnap.edge.a], eB = graph.nodes[eSnap.edge.b];

    const startEdges = [
      { to: sSnap.edge.a, len: hypot(sSnap.x - sA.x, sSnap.y - sA.y), name: sSnap.edge.name },
      { to: sSnap.edge.b, len: hypot(sSnap.x - sB.x, sSnap.y - sB.y), name: sSnap.edge.name }
    ];
    const endLinks = new Map();
    endLinks.set(eSnap.edge.a, { len: hypot(eSnap.x - eA.x, eSnap.y - eA.y), name: eSnap.edge.name });
    endLinks.set(eSnap.edge.b, { len: hypot(eSnap.x - eB.x, eSnap.y - eB.y), name: eSnap.edge.name });

    const gScore = new Float64Array(N + 2).fill(Infinity);
    const parent = new Int32Array(N + 2).fill(-1);
    const viaName = new Array(N + 2);
    const closed = new Uint8Array(N + 2);

    const heap = new MinHeap();
    gScore[START_ID] = 0;
    heap.push(START_ID, hypot(eSnap.x - sSnap.x, eSnap.y - sSnap.y));

    let found = false;
    while (heap.a.length) {
      const cur = heap.pop();
      const u = cur.id;
      if (closed[u]) continue;
      closed[u] = 1;
      if (u === END_ID) { found = true; break; }

      const edges = u === START_ID ? startEdges : graph.nodes[u].edges;
      for (let i = 0; i < edges.length; i += 1) {
        const e = edges[i];
        const v = e.to;
        if (closed[v]) continue;
        const stepCost = e.cost !== undefined ? e.cost : e.len;
        const ng = gScore[u] + stepCost;
        if (ng < gScore[v]) {
          gScore[v] = ng;
          parent[v] = u;
          viaName[v] = e.name || '';
          const nv = graph.nodes[v];
          heap.push(v, ng + hypot(eSnap.x - nv.x, eSnap.y - nv.y));
        }
      }
      // 도착 선분의 양 끝점에 도달했을 때 가상 END_ID로 연결
      const toEnd = endLinks.get(u);
      if (toEnd && !closed[END_ID]) {
        const ng = gScore[u] + toEnd.len;
        if (ng < gScore[END_ID]) {
          gScore[END_ID] = ng;
          parent[END_ID] = u;
          viaName[END_ID] = toEnd.name || '';
          heap.push(END_ID, ng);
        }
      }
    }

    if (!found) return fallback();

    // 경로 복원
    const chain = [];
    const segNames = [];
    let cur = END_ID;
    while (cur !== -1) {
      chain.push(cur);
      if (cur !== START_ID) segNames.push(viaName[cur] || '');
      cur = parent[cur];
    }
    chain.reverse();
    segNames.reverse();

    const rawPts = [];
    const rawNames = [];
    const pushPt = (x, y, name) => {
      if (rawPts.length) {
        const prev = rawPts[rawPts.length - 1];
        if (hypot(x - prev.x, y - prev.y) < 1.2) return;
        rawNames.push(name || '');
      }
      rawPts.push({ x, y });
    };

    pushPt(from.x, from.y, '');
    pushPt(sSnap.x, sSnap.y, sSnap.edge.name || '');
    for (let i = 1; i < chain.length - 1; i += 1) {
      const n = graph.nodes[chain[i]];
      pushPt(n.x, n.y, segNames[i - 1] || '');
    }
    pushPt(eSnap.x, eSnap.y, segNames[segNames.length - 1] || eSnap.edge.name || '');
    pushPt(to.x, to.y, eSnap.edge.name || '');

    const exact = polylineLength(rawPts);
    // 비정상적인 우회(직선거리의 3.2배 초과 & 250m 이상 차이) 방지
    if (exact > straightD * 3.2 + 250) return fallback();

    const m = Math.max(5, Math.round(exact / 5) * 5);
    return {
      kind: 'street',
      points: rawPts,
      metres: m,
      exactMetres: exact,
      minutes: Math.max(1, Math.round(m / WALK_MPM)),
      steps: buildSteps(rawPts, rawNames, o.fromName, o.toName, m)
    };
  }

  function polylineLength(pts) {
    let total = 0;
    for (let i = 1; i < pts.length; i += 1) {
      total += hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    return total;
  }

  // ---------- 턴바이턴 한국어 도보 안내 생성 ----------
  // 좌표계: x=동쪽(+), y=남쪽(+). 외적 cross = dx1*dy2 - dy1*dx2 > 0 => 우회전, < 0 => 좌회전
  function classifyTurn(dx1, dy1, dx2, dy2) {
    const l1 = hypot(dx1, dy1);
    const l2 = hypot(dx2, dy2);
    if (l1 < 0.5 || l2 < 0.5) return 'straight';
    const dot = clamp((dx1 * dx2 + dy1 * dy2) / (l1 * l2), -1, 1);
    const angle = Math.acos(dot) * (180 / Math.PI);
    if (angle < 28) return 'straight';
    const cross = dx1 * dy2 - dy1 * dx2;
    if (angle >= 145) return 'uturn';
    if (angle < 62) return cross > 0 ? 'slight-right' : 'slight-left';
    return cross > 0 ? 'right' : 'left';
  }

  function turnWord(turn) {
    return {
      straight: '직진',
      'slight-right': '오른쪽 방향',
      right: '우회전',
      'slight-left': '왼쪽 방향',
      left: '좌회전',
      uturn: '유턴'
    }[turn] || '이동';
  }

  function buildSteps(pts, segNames, fromName, toName, totalMetres) {
    const startLabel = fromName ? fromName + ' 출발' : '출발지에서 출발';
    const endLabel = toName ? toName + ' 도착' : '목적지 도착';
    if (!pts || pts.length < 2) {
      return [
        { kind: 'start', text: startLabel, metres: 0, distAt: 0, pointIndex: 0 },
        { kind: 'arrive', text: endLabel, metres: 0, distAt: totalMetres, pointIndex: 0 }
      ];
    }

    // 구간별 누적 거리 계산
    const cum = [0];
    for (let i = 1; i < pts.length; i += 1) {
      cum.push(cum[i - 1] + hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }

    // 의미 있는 회전/도로명 변화 지점 수집
    // 첫 구간(출발지->도로 스냅)과 마지막 구간(도로 스냅->가게 문 앞)의 짧은 수직 진입은 인접 도로 안내에 자연스럽게 합친다
    const lastSegIdx = pts.length - 2;
    let arriveSide = '';
    if (pts.length >= 3) {
      const fDx1 = pts[lastSegIdx].x - pts[lastSegIdx - 1].x;
      const fDy1 = pts[lastSegIdx].y - pts[lastSegIdx - 1].y;
      const fDx2 = pts[lastSegIdx + 1].x - pts[lastSegIdx].x;
      const fDy2 = pts[lastSegIdx + 1].y - pts[lastSegIdx].y;
      const snapLen = hypot(fDx2, fDy2);
      if (snapLen <= 28) {
        const ft = classifyTurn(fDx1, fDy1, fDx2, fDy2);
        if (ft === 'right' || ft === 'slight-right') arriveSide = '오른쪽 ';
        else if (ft === 'left' || ft === 'slight-left') arriveSide = '왼쪽 ';
      }
    }

    const rawMoves = [];
    let segStartIdx = 0;
    let curTurn = 'straight';
    let curStreet = segNames[0] || segNames[1] || '';
    let accDist = hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);

    for (let i = 1; i < pts.length - 1; i += 1) {
      const dx1 = pts[i].x - pts[i - 1].x;
      const dy1 = pts[i].y - pts[i - 1].y;
      const dx2 = pts[i + 1].x - pts[i].x;
      const dy2 = pts[i + 1].y - pts[i].y;
      const nextLen = hypot(dx2, dy2);
      const nextName = segNames[i] || '';
      const turn = classifyTurn(dx1, dy1, dx2, dy2);
      const isStartSnap = (i === 1 && accDist < 20);
      const isEndSnap = (i === lastSegIdx && nextLen <= 28);
      const nameChanged = Boolean(nextName && curStreet && nextName !== curStreet);

      if (!isStartSnap && !isEndSnap && ((turn !== 'straight' && accDist >= 12 && nextLen >= 8) || (nameChanged && accDist >= 25))) {
        rawMoves.push({
          turn: curTurn,
          street: curStreet,
          metres: Math.max(5, Math.round(accDist / 5) * 5),
          distAt: cum[segStartIdx],
          pointIndex: segStartIdx
        });
        segStartIdx = i;
        curTurn = turn;
        curStreet = nextName || curStreet;
        accDist = nextLen;
      } else {
        if ((!curStreet || isStartSnap) && nextName) curStreet = nextName;
        accDist += nextLen;
      }
    }
    rawMoves.push({
      turn: curTurn,
      street: curStreet,
      metres: Math.max(5, Math.round(accDist / 5) * 5),
      distAt: cum[segStartIdx],
      pointIndex: segStartIdx
    });

    const steps = [{
      kind: 'start',
      text: startLabel,
      street: rawMoves[0] ? rawMoves[0].street : '',
      metres: 0,
      distAt: 0,
      pointIndex: 0
    }];

    rawMoves.forEach((mv, idx) => {
      const road = mv.street || '성수 골목길';
      let text;
      if (idx === 0) {
        text = mv.street ? road + ' 따라 ' + mv.metres + 'm 이동' : '골목길 따라 ' + mv.metres + 'm 이동';
      } else if (mv.turn === 'straight') {
        text = road + ' 방면 직진 ' + mv.metres + 'm';
      } else {
        const w = turnWord(mv.turn);
        text = mv.street ? road + ' 방면 ' + w + ' 후 ' + mv.metres + 'm' : w + ' 후 ' + mv.metres + 'm 이동';
      }
      steps.push({
        kind: mv.turn,
        text,
        street: mv.street || '',
        metres: mv.metres,
        distAt: mv.distAt,
        pointIndex: mv.pointIndex
      });
    });

    steps.push({
      kind: 'arrive',
      text: arriveSide ? arriveSide + endLabel : endLabel,
      street: '',
      metres: 0,
      distAt: cum[cum.length - 1],
      pointIndex: pts.length - 1
    });

    return steps;
  }

  // ---------- 20시 30분 점등 가게 최적 도보 순회 코스 (TSP) ----------
  // shops: [{ id, label, trade, x, y }], start: { x, y, name }, firstId: 내가 예약한 가게 id(선택)
  function planCourse(start, shops, opts) {
    const o = opts || {};
    if (!shops || !shops.length) return null;
    const list = shops.slice(0, 8); // 최대 8곳까지 정확 탐색
    const n = list.length;

    // 시작점(0) + 가게들(1..n) 간 거리/경로 캐시
    const pts = [{ x: start.x, y: start.y, name: start.name || '' }].concat(
      list.map((s) => ({ x: s.x, y: s.y, name: s.label }))
    );

    const routeCache = new Map();
    const getLeg = (i, j) => {
      const key = i + '>' + j;
      let r = routeCache.get(key);
      if (!r) {
        r = findPath(pts[i], pts[j], { mapData: o.mapData, fromName: pts[i].name, toName: pts[j].name });
        routeCache.set(key, r);
      }
      return r;
    };

    // 먼저 직선 거리 근사로 최적 순서 구하고, n <= 7이면 실제 도로 거리로 정확 탐색!
    const distM = Array.from({ length: n + 1 }, () => new Float64Array(n + 1));
    for (let i = 0; i <= n; i += 1) {
      for (let j = i + 1; j <= n; j += 1) {
        const d = n <= 6
          ? getLeg(i, j).exactMetres
          : hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        distM[i][j] = d;
        distM[j][i] = d;
      }
    }

    const firstIdx = o.firstId ? list.findIndex((s) => s.id === o.firstId) : -1;
    let bestOrder = null;
    let bestCost = Infinity;

    if (n <= 7) {
      // 모든 순열 탐색 (n=5 -> 120, 첫 가게 고정 시 24회: < 0.1ms)
      const used = new Uint8Array(n);
      const cur = [];
      const dfs = (prevNode, cost) => {
        if (cost >= bestCost) return;
        if (cur.length === n) {
          bestCost = cost;
          bestOrder = cur.slice();
          return;
        }
        for (let i = 0; i < n; i += 1) {
          if (used[i]) continue;
          if (cur.length === 0 && firstIdx >= 0 && i !== firstIdx) continue;
          used[i] = 1;
          cur.push(i);
          dfs(i + 1, cost + distM[prevNode][i + 1]);
          cur.pop();
          used[i] = 0;
        }
      };
      dfs(0, 0);
    } else {
      // 최근접 이웃 휴리스틱
      const used = new Uint8Array(n);
      bestOrder = [];
      let prev = 0;
      if (firstIdx >= 0) {
        used[firstIdx] = 1;
        bestOrder.push(firstIdx);
        prev = firstIdx + 1;
      }
      while (bestOrder.length < n) {
        let pick = -1, bd = Infinity;
        for (let i = 0; i < n; i += 1) {
          if (used[i]) continue;
          if (distM[prev][i + 1] < bd) { bd = distM[prev][i + 1]; pick = i; }
        }
        used[pick] = 1;
        bestOrder.push(pick);
        prev = pick + 1;
      }
    }

    // 최종 순서의 실제 도로 경로 이어붙이기
    const stops = [];
    const fullPoints = [];
    let totalExact = 0;
    let prevNode = 0;
    bestOrder.forEach((shopIdx, seq) => {
      const leg = getLeg(prevNode, shopIdx + 1);
      totalExact += leg.exactMetres;
      const shop = list[shopIdx];
      leg.points.forEach((p, pi) => {
        if (pi === 0 && fullPoints.length) return;
        fullPoints.push(p);
      });
      stops.push({
        order: seq + 1,
        id: shop.id,
        label: shop.label,
        trade: shop.trade,
        x: shop.x,
        y: shop.y,
        legMetres: leg.metres,
        legMinutes: leg.minutes,
        cumMetres: Math.max(5, Math.round(totalExact / 5) * 5),
        cumMinutes: Math.max(1, Math.round(totalExact / WALK_MPM)),
        route: leg
      });
      prevNode = shopIdx + 1;
    });

    const totalMetres = Math.max(5, Math.round(totalExact / 5) * 5);
    return {
      start: { x: start.x, y: start.y, name: start.name || '' },
      stops,
      points: fullPoints,
      totalMetres,
      totalMinutes: Math.max(1, Math.round(totalMetres / WALK_MPM))
    };
  }

  // ---------- 경로 위 위치 보간 & 도보 시뮬레이터 ----------
  function sampleAlong(points, dist) {
    if (!points || !points.length) return { x: 0, y: 0, deg: 0, progress: 0, segIndex: 0 };
    if (points.length === 1) return { x: points[0].x, y: points[0].y, deg: 0, progress: 1, segIndex: 0 };
    const total = polylineLength(points);
    if (total < 1e-4) return { x: points[0].x, y: points[0].y, deg: 0, progress: 1, segIndex: 0 };
    const target = clamp(dist, 0, total);
    let acc = 0;
    for (let i = 1; i < points.length; i += 1) {
      const ax = points[i - 1].x, ay = points[i - 1].y;
      const bx = points[i].x, by = points[i].y;
      const seg = hypot(bx - ax, by - ay);
      if (acc + seg >= target || i === points.length - 1) {
        const t = seg > 1e-4 ? clamp((target - acc) / seg, 0, 1) : 1;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t;
        const deg = Math.round((((Math.atan2(bx - ax, -(by - ay)) * 180) / Math.PI) % 360 + 360) % 360);
        return { x, y, deg, progress: target / total, segIndex: i - 1 };
      }
      acc += seg;
    }
    const last = points[points.length - 1];
    return { x: last.x, y: last.y, deg: 0, progress: 1, segIndex: points.length - 1 };
  }

  function stepIndexAt(steps, walkedDist, totalDist) {
    if (!steps || !steps.length) return 0;
    if (walkedDist >= totalDist - 2) return steps.length - 1;
    let active = 0;
    for (let i = 0; i < steps.length - 1; i += 1) {
      if (walkedDist >= (steps[i].distAt || 0) - 1) active = i;
    }
    // 출발 직후 첫 이동 안내로 전환
    if (active === 0 && walkedDist > 3 && steps.length > 2) active = 1;
    return active;
  }

  function createWalker(route, opts) {
    const o = opts || {};
    const total = polylineLength(route.points);
    let walked = 0;
    let speed = o.speed || 1; // 1x = 20 m/s (약 150m 경로를 7.5초에 체험)
    const BASE_MPS = 20;
    let playing = false;
    let arrived = false;
    let raf = 0;
    let lastTs = 0;

    function snapshot() {
      const pos = sampleAlong(route.points, walked);
      const remExact = Math.max(0, total - walked);
      const remainingMetres = arrived || remExact < 3 ? 0 : Math.max(5, Math.round(remExact / 5) * 5);
      const remainingMinutes = remainingMetres === 0 ? 0 : Math.max(1, Math.round(remainingMetres / WALK_MPM));
      const stepIndex = stepIndexAt(route.steps, walked, total);
      return {
        x: pos.x,
        y: pos.y,
        deg: pos.deg,
        progress: pos.progress,
        walked,
        total,
        remainingMetres,
        remainingMinutes,
        stepIndex,
        step: route.steps[stepIndex] || null,
        playing,
        arrived,
        speed
      };
    }

    function emit() {
      if (typeof o.onUpdate === 'function') o.onUpdate(snapshot());
    }

    function tick(ts) {
      raf = 0;
      if (!playing) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      walked = Math.min(total, walked + dt * BASE_MPS * speed);
      if (walked >= total) {
        arrived = true;
        playing = false;
        emit();
        if (typeof o.onArrive === 'function') o.onArrive(snapshot());
        return;
      }
      emit();
      if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(tick);
    }

    return {
      snapshot,
      play() {
        if (arrived) { walked = 0; arrived = false; }
        if (playing) return;
        playing = true;
        lastTs = 0;
        emit();
        if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(tick);
      },
      pause() {
        playing = false;
        if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
        raf = 0;
        emit();
      },
      toggle() { if (playing) this.pause(); else this.play(); },
      setSpeed(s) { speed = s === 2 ? 2 : 1; emit(); },
      reset() {
        this.pause();
        walked = 0;
        arrived = false;
        emit();
      },
      advanceBy(metres) {
        walked = clamp(walked + metres, 0, total);
        if (walked >= total) { arrived = true; playing = false; }
        emit();
        return snapshot();
      },
      destroy() {
        playing = false;
        if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
        raf = 0;
      }
    };
  }

  A.nav = {
    WALK_MPM,
    getGraph,
    findPath,
    planCourse,
    sampleAlong,
    createWalker,
    polylineLength,
    classifyTurn,
    turnWord
  };
  if (typeof module !== 'undefined') module.exports = A.nav;
})(globalThis.Alley = globalThis.Alley || {});
