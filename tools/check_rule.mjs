// 점등 규칙 검산: 가상 골목으로 두 가지를 확인한다. 실제 수요를 확인하는 것은 아니다.
//   1) 파이썬으로 따로 만든 규칙(check_rule.py)과 3,000건의 결과가 같은지
//   2) 안 되는 가게를 한 곳씩 아무 순서로 빼도 12만 건의 결과가 같은지
// 쓰는 법: node tools/check_rule.mjs [파이썬 실행 파일]. 적지 않으면 흔한 이름을 차례로 찾는다
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { lightAlley } = createRequire(import.meta.url)('../js/engine.js');

// 씨앗이 같으면 언제 돌려도 같은 골목이 나온다 (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function alley(r) {
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const n = int(1, 12);
  const shops = Array.from({ length: n }, (_, i) => ({ id: 'S' + i, k: int(0, 8), m: int(1, 10) }));
  const pledges = [];
  for (const s of shops) {
    const count = Math.max(0, s.m + int(-2, 4));
    for (let v = 0; v < count; v += 1) pledges.push({ visitor: s.id + v, shop: s.id });
  }
  // 같은 손님이 같은 가게에 두 번 누른 것도 섞는다
  if (pledges.length) pledges.push(pledges[int(0, pledges.length - 1)]);
  return { shops, pledges };
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const result = (c) => {
  const j = lightAlley(c.shops, c.pledges);
  return { lit: j.lit, stable: j.stable.slice().sort() };
};

// 아무 순서로 한 곳씩 빼기
function oneByOne(c, r) {
  const people = new Map(c.shops.map((s) => [s.id, new Set()]));
  c.pledges.forEach((p) => people.get(p.shop).add(p.visitor));
  let on = c.shops.slice();
  while (true) {
    const bad = on.filter((s) => people.get(s.id).size < s.m || on.length - 1 < s.k);
    if (!bad.length) return on.map((s) => s.id).sort();
    const out = bad[Math.floor(r() * bad.length)];
    on = on.filter((s) => s !== out);
  }
}

const r = rng(20261218);

const cases = Array.from({ length: 3000 }, () => alley(r));
const names = process.argv[2] ? [process.argv[2]] : ['python3', 'py', 'python'];
const python = names.find((x) => {
  const v = spawnSync(x, ['-c', 'print(3)'], { encoding: 'utf8', timeout: 5000 });
  return v.status === 0 && v.stdout.trim() === '3';
});
if (!python) {
  console.error('파이썬 3을 찾지 못했어요. 실행 파일을 뒤에 적어 주세요: node tools/check_rule.mjs <파이썬 실행 파일>');
  process.exit(1);
}
const run = spawnSync(python, [fileURLToPath(new URL('./check_rule.py', import.meta.url))], { input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 60000 });
if (run.status !== 0) {
  console.error('파이썬을 실행하지 못했어요.', run.error ? run.error.message : run.stderr);
  process.exit(1);
}
const other = JSON.parse(run.stdout);
let wrong = 0;
let lit = 0;
cases.forEach((c, i) => {
  const j = result(c);
  if (j.lit) lit += 1;
  if (j.lit !== other[i].lit || !same(j.stable, other[i].stable)) wrong += 1;
});
console.log('파이썬과 견주기: ' + cases.length.toLocaleString('ko-KR') + '건 중 다른 것 ' + wrong + '건 (켜진 골목 ' + lit + ', 꺼진 골목 ' + (cases.length - lit) + ')');

let odd = 0;
let orders = 0;
for (let i = 0; i < 4000; i += 1) {
  const c = alley(r);
  const want = result(c).stable;
  for (let k = 0; k < 30; k += 1) {
    orders += 1;
    if (!same(oneByOne(c, r), want)) odd += 1;
  }
}
console.log('순서 바꾸기: 골목 4,000곳을 30번씩, ' + orders.toLocaleString('ko-KR') + '건 중 다른 것 ' + odd + '건');
process.exit(wrong || odd ? 1 : 0);
