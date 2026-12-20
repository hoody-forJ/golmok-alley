#!/usr/bin/env node
// 성수역 · 뚝섬역 · 서울숲역 일대 OpenStreetMap 실제 매장(POI) 수집 및 정제 스크립트
// 출처: © OpenStreetMap contributors (ODbL 1.0)
// 출력: data/map/seongsu-pois.js (외부 API 호출 없이 오프라인·정적 배포에서 즉시 사용)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ORIGIN_LAT = 37.544569;
const ORIGIN_LON = 127.056102;
const KX = 88373;
const KY = 110988;

// 성수역(0,0), 뚝섬역(-768,-296), 서울숲역(-1004,108), 연무장길, 성수카페거리 일대를 3개 타일로 분할 조회
const TILES = [
  { name: '성수역·연무장길', bbox: '127.0500,37.5390,127.0640,37.5495' },
  { name: '뚝섬역·성수1가', bbox: '127.0415,37.5435,127.0505,37.5510' },
  { name: '서울숲역·서울숲길', bbox: '127.0390,37.5390,127.0505,37.5440' }
];

const CAT_MAP = {
  // 카페
  cafe: 'cafe',
  coffee: 'cafe',
  tea: 'cafe',
  // 디저트·베이커리
  bakery: 'dessert',
  pastry: 'dessert',
  confectionery: 'dessert',
  chocolate: 'dessert',
  ice_cream: 'dessert',
  // 바·펍
  bar: 'bar',
  pub: 'bar',
  // 식당
  restaurant: 'food',
  fast_food: 'food',
  // 소품·서점·편집샵·공방
  gift: 'goods',
  books: 'goods',
  boutique: 'goods',
  stationery: 'goods',
  clothes: 'goods',
  art: 'goods',
  craft: 'goods',
  interior_decoration: 'goods',
  variety_store: 'goods',
  florist: 'goods',
  cosmetics: 'goods',
  perfumery: 'goods'
};

// 대형 프랜차이즈 판별 (로컬 매장만 보기 필터용)
const CHAIN_RE = new RegExp([
  '스타벅스', 'starbucks', '투썸', 'twosome', '메가\\s*mgc', '메가커피', 'mega\\s*coffee',
  '컴포즈', 'compose', '빽다방', '이디야', 'ediya', '공차', 'gong\\s*cha', '할리스', 'hollys',
  '폴\\s*바셋', 'paul\\s*bassett', '파스쿠찌', 'pascucci', '엔제리너스', '탐앤탐스', '커피빈', 'coffee\\s*bean',
  '더벤티', '매머드', 'mammoth', '바나프레소', 'banapresso', '블루보틀', 'blue\\s*bottle', '테라로사',
  '파리바게뜨', 'paris\\s*baguette', '뚜레쥬르', 'tous\\s*les\\s*jours', '던킨', 'dunkin', '배스킨라빈스', 'baskin',
  '설빙', '서브웨이', '써브웨이', 'subway', '맥도날드', 'mcdonald', '버거킹', 'burger\\s*king', '롯데리아',
  '맘스터치', 'kfc', '노브랜드\\s*버거', '쉐이크쉑', 'shake\\s*shack', '파이브가이즈', 'five\\s*guys',
  '본죽', '김밥천국', '고봉민', '역전우동', '홍콩반점', '새마을식당', '한신포차', '교촌', 'bhc', 'bbq', '굽네', '네네치킨',
  '토프레소', '비어킹', '역전할머니맥주', '크라운호프', '생활맥주', '이차돌', '명륜진사갈비', '하남돼지집', '쿠우쿠우', '도미노', '피자헛', '파파존스',
  '노래방', 'pc방', '당구장', '올리브영', '다이소', '무신사\\s*스탠다드', '유니클로', '자라', 'h&m', '나이키', '아디다스'
].join('|'), 'i');

// 야간 골목 탐색과 거리가 먼 업종명 제외 (노래방 등)
const EXCLUDE_RE = /노래방|노래연습장|PC방|당구장|스크린골프|세탁|부동산|약국|병원|의원|치과|편의점|CU\b|GS25|세븐일레븐|이마트24/i;

function toXY(lat, lon) {
  return {
    x: Math.round((lon - ORIGIN_LON) * KX),
    y: Math.round(-(lat - ORIGIN_LAT) * KY)
  };
}

async function fetchTile(tile) {
  const url = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=' + tile.bbox;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'golmok-alley-poi-builder/1.0' },
    signal: AbortSignal.timeout(25000)
  });
  if (!res.ok) throw new Error(tile.name + ' HTTP ' + res.status);
  return res.json();
}

async function main() {
  const seenIds = new Set();
  const seenNames = new Map();
  const out = [];

  for (const tile of TILES) {
    console.log('Fetching', tile.name, '...');
    const data = await fetchTile(tile);
    const els = data.elements || [];
    const nodes = new Map();
    for (const e of els) if (e.type === 'node') nodes.set(e.id, e);

    for (const e of els) {
      const osmKey = e.type + '/' + e.id;
      if (seenIds.has(osmKey)) continue;
      seenIds.add(osmKey);
      const t = e.tags;
      if (!t) continue;
      const rawName = (t['name:ko'] || t.name || '').trim();
      if (!rawName || rawName.length < 2 || rawName.length > 42) continue;
      if (EXCLUDE_RE.test(rawName)) continue;

      const rawCat = t.amenity && CAT_MAP[t.amenity] ? t.amenity
        : t.shop && CAT_MAP[t.shop] ? t.shop : null;
      if (!rawCat) continue;
      const cat = CAT_MAP[rawCat];

      let lat = e.lat;
      let lon = e.lon;
      if ((!lat || !lon) && e.nodes && e.nodes.length) {
        let slat = 0, slon = 0, cnt = 0;
        for (const nid of e.nodes) {
          const nd = nodes.get(nid);
          if (nd) { slat += nd.lat; slon += nd.lon; cnt += 1; }
        }
        if (cnt) { lat = slat / cnt; lon = slon / cnt; }
      }
      if (!lat || !lon) continue;

      const { x, y } = toXY(lat, lon);
      // 성수동 지도 범위 안쪽만 포함
      if (x < -1600 || x > 950 || y < -800 || y > 750) continue;

      // 근접 동일 상호 중복 제거 (35m 이내 같은 이름)
      const norm = rawName.toLowerCase().replace(/\s+/g, '');
      const prev = seenNames.get(norm);
      if (prev && Math.hypot(prev.x - x, prev.y - y) < 35) continue;
      seenNames.set(norm, { x, y });

      const item = {
        id: 'osm-' + e.id,
        n: rawName,
        c: cat,
        x,
        y,
        lat: Number(lat.toFixed(6)),
        lon: Number(lon.toFixed(6))
      };
      if (t.opening_hours) item.h = String(t.opening_hours).slice(0, 60);
      const street = (t['addr:street'] || '').trim();
      if (street) item.st = street;
      if (t.cuisine) item.cu = String(t.cuisine).split(';')[0].trim().slice(0, 24);
      if (CHAIN_RE.test(rawName)) item.ch = 1;
      out.push(item);
    }
  }

  // 성수역 중심에서 가까운 순으로 정렬해 일관성 유지
  out.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));

  const counts = {};
  let localCnt = 0, hoursCnt = 0;
  for (const p of out) {
    counts[p.c] = (counts[p.c] || 0) + 1;
    if (!p.ch) localCnt += 1;
    if (p.h) hoursCnt += 1;
  }
  console.log('Total cleaned POIs:', out.length, '| Local:', localCnt, '| With hours:', hoursCnt);
  console.log('By category:', counts);

  const today = new Date().toISOString().slice(0, 10);
  const payload = {
    v: 1,
    date: today,
    credit: '© OpenStreetMap contributors (ODbL 1.0)',
    pois: out
  };
  const header = '// tools/fetch_seongsu_pois.mjs가 OpenStreetMap 공식 데이터에서 만든 실제 성수동 매장 목록이다.\n' +
    '// © OpenStreetMap contributors, Open Database License(ODbL) 1.0\n';
  const js = header + '(function (A) {\n  A.pois = A.pois || {};\n  A.pois["seongsu"] = ' + JSON.stringify(payload) + ';\n  if (typeof module !== "undefined") module.exports = A.pois["seongsu"];\n})(globalThis.Alley = globalThis.Alley || {});\n';

  const dest = path.join(__dirname, '..', 'data', 'map', 'seongsu-pois.js');
  fs.writeFileSync(dest, js, 'utf8');
  console.log('Wrote', dest, '(' + Math.round(js.length / 1024) + ' KB)');
}

main().catch((err) => { console.error(err); process.exit(1); });
