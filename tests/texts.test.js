// 화면 문구의 예약: 지금 사실이 아닌 말, 정해지지 않은 말은 어느 화면에도 쓰지 않는다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
for (const f of ['brand', 'copy', 'engine', 'suggest', 'alley', 'nights', 'sources', 'survey']) require('../js/' + f + '.js');
const A = globalThis.Alley;

// 설명 줄은 화면에 나오지 않으니 뺀다
const read = (f) => {
  const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
  return f.endsWith('.js') ? t.replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '') : t;
};
const SCREEN = ['index.html', 'js/copy.js', 'js/alley.js', 'js/suggest.js', 'js/sources.js', 'js/survey.js', 'js/ui.js', 'js/report.js', 'js/charts.js', 'js/about.js', 'js/range.js', 'js/guest.js', 'js/effect.js', 'js/together.js', 'js/mapview.js', 'js/decide.js', 'js/visit.js', 'js/buyer.js', 'js/present.js', 'js/towns.js'];

test('쓰지 않기로 한 말이 화면 코드와 문구에 없다', () => {
  // 처음이라는 자랑, 정해지지 않은 협력, 사람을 흩어 놓는다는 말, 어려운 말
  const banned = ['최초', '유일', '손익분기', '완화', '분산', '협약', '제휴', '확정', 'MOU', '실시간으로', '100%'];
  for (const f of SCREEN) {
    const t = read(f);
    for (const w of banned) assert.ok(!t.includes(w), f + ': ' + w);
  }
  // '실시간'은 서울시 자료의 이름에만 쓴다. 기록한 값을 지금 값이라고 하지 않는다
  for (const f of SCREEN) assert.ok(!read(f).replaceAll('실시간 도시데이터', '').includes('실시간'), f + ': 실시간');
});

test('처음 화면: 왜, 근거, 무엇이 다른지', () => {
  const c = A.copy.intro;
  assert.equal(c.why.length, 2);
  assert.match(c.why[0].text, /48곳/);
  assert.match(c.why[1].big, /3~5건/);
  // 분기 통계의 값에는 다섯 밤의 기록과 왜 다른지 함께 적는다
  assert.match(c.whyMore, /45\.2%.*10\.9%.*기간, 장소, 업종/);
  assert.match(c.whySource, /2025년 4분기/);
  assert.equal(c.diff.length, 2);
  for (const t of c.diff) assert.ok(t.length > 20 && t.endsWith('요.'));
});

test('인건비 줄은 누가 몇 명 남는지에 따라 바뀐다', () => {
  const w = A.copy.condition.wage;
  assert.equal(w(true, 1), '22시~23시 30분 사장님 인건비');
  assert.equal(w(false, 1), '22시~23시 30분 직원 인건비');
  assert.equal(w(true, 2), '22시~23시 30분 사장님 포함 2명 인건비');
  assert.equal(w(false, 2), '22시~23시 30분 직원 2명 인건비');
});

test('오는 비율은 가정이라고 밝힌다', () => {
  const s = A.copy.condition.suggest;
  assert.equal(s(10, 0.3), '예약한 10명 중 3명이 와서 결제한다고 보고 10명을 추천해요.');
  assert.match(A.copy.condition.basis.rate, /가정이에요. 어느 가게나 10명 중 3명/);
});

test('계획은 계획으로 쓴다: 무료, 이용료 제안, 시범은 협의 전', () => {
  const p = A.copy.report.plan;
  assert.equal(p.length, 3);
  assert.match(p[0], /무료/);
  assert.match(p[0], /제안할 계획/);
  assert.match(p[1], /제안하려고/);
  assert.match(p[1], /협의 전/);
  assert.match(p[2], /가정/);
});

test('물어본 답: 성수 가게에 물은 수만 적고, 수가 맞아야 나온다', () => {
  const d = A.survey.data;
  assert.equal(d.phone + d.message, d.asked);
  assert.equal(d.join + d.look + d.hard, d.answered);
  assert.deepEqual(A.survey.lines(), [
    '2026년 12월 17~18일에 전화 30곳과 메시지 8곳, 모두 38곳에 물어 3곳이 답했어요.',
    '지금 참여하겠다는 곳은 없었어요. 조건을 더 봐야 한다는 곳이 1곳, 어렵다는 곳이 2곳이에요.',
    '그래서 한 곳씩이 아니라 상인회와 구청을 통해 골목 단위로 물으려 해요. 조건을 거는 가게가 5곳이 안 되는 골목은 시작하지 않아요.'
  ]);
  assert.match(A.copy.survey.fine, /세 곳의 답으로 성수 전체를 말할 수는 없어요/);
});

test('방에 들어온 휴대폰: 끊김, 닫힘, 닿지 않은 예약의 말이 있다', () => {
  for (const k of ['lost', 'gone', 'goneBody', 'missed', 'connecting', 'early', 'waiting', 'alone']) assert.ok(A.copy.room[k] && A.copy.room[k].length > 3, k);
});

test('예약 수가 차도 이웃 충족은 별도이고 실거래를 보장하지 않는다', () => {
  assert.match(A.copy.shop.title(10,10), /이웃/);
  assert.match(A.copy.report.crowd('붐빔'), /계획/);
  assert.match(A.copy.report.plan[1], /골목마다/);
});
test('물어본 답: 합계가 어긋나거나 날짜가 없으면 숨긴다', () => {
  const d = A.survey.data;
  assert.deepEqual(A.survey.lines({ ...d, phone: 29 }), []);
  assert.deepEqual(A.survey.lines({ ...d, hard: 1 }), []);
  assert.deepEqual(A.survey.lines({ ...d, answered: 40, hard: 39 }), []);
  assert.deepEqual(A.survey.lines({ ...d, from: '' }), []);
  assert.deepEqual(A.survey.lines({ ...d, from: '2026-12-19' }), []);
  assert.deepEqual(A.survey.lines({ ...d, look: 1.5, hard: 1.5 }), []);
  assert.equal(A.survey.facts({ ...d, phone: 29 }), null);
  assert.match(A.survey.lines({ ...d, join: 1, hard: 1 })[1], /^지금 참여하겠다는 곳은 1곳이에요/);
});

test('화면 코드가 부르는 문구와 함수가 copy.js에 모두 있다', () => {
  const missing = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'js')).filter((x) => x.endsWith('.js'))) {
    for (const m of fs.readFileSync(path.join(ROOT, 'js', f), 'utf8').matchAll(/(?:\bT\(\)|A\.copy)\.([a-zA-Z]+)(?:\.([a-zA-Z]+))?(\()?/g)) {
      const part = A.copy[m[1]];
      const last = m[2] && part ? part[m[2]] : part;
      const listCall = m[3] && ['map', 'forEach', 'filter'].includes(m[2]);
      if (last === undefined || (m[3] && !listCall && typeof last !== 'function')) missing.push(f + ' ' + m[0]);
    }
  }
  assert.deepEqual(missing, []);
});

test('더 필요한 예약은 어느 가게의 것인지 이름으로 말한다', () => {
  const m = A.copy.guest.meterOff;
  assert.equal(m(1, 5, '카페 A'), '카페 A에 1명만 더 신청하면 5곳이 영업을 연장할 수 있어요.');
  assert.equal(m(3, 5, '식당 F'), '식당 F에 3명이 더 신청하면 5곳이 영업을 연장할 수 있어요.');
  assert.equal(m(7, 5, ''), '7명이 더 신청하면 5곳이 영업을 연장할 수 있어요.');
});

test('식당에 두는 안내지: 무료이고 못 가면 취소해 달라고 하고 가상이라고 쓴다', () => {
  const p = globalThis.Alley.copy.shop.poster;
  assert.equal(p.steps.length, 3);
  assert.match(p.free, /무료.*20시 30분 전에 취소해 주세요/);
  assert.match(p.note, /가상/);
});

// copy.js가 만들 수 있는 모든 문구를 하나씩 꺼내 본다: 글은 그대로, 함수는 예시 값으로 불러서.
// 손님이 하는 일은 '예약'이다(FACTS_RULES A9). 예전 말과 쓰지 않기로 한 말이 어느 문구에도 없어야 한다
test('copy.js의 모든 문구: 예전 말, 쓰지 않는 말, 확정이 없다', () => {
  require('../js/nights.js');
  const N = A.nights;
  const night = N.nights[N.nights.length - 1];
  const sv = A.survey.data;
  const plan = { need: 3, n: 10, came: 4, m: 10, promised: 10 };
  const samples = [
    [], ['카페 A'], ['카페 L'], [1], [3], [0], [10, 10], [9, 10], [3, 5], [1, 5, '카페 A'], [7, 5, ''],
    ['카페 A', 3], ['카페 A', 4, 2], [70, '카페 A, 카페 B'], [true, 1], [false, 2], [true], [false],
    ['14,224원', '카페'], ['카페', true, true, 2], ['카페', false, false, 1], [150, 2], [150, 0], [50, 1000, 'm'],
    [plan], [{ ...plan, came: 2 }], [{ ...plan, came: 0 }], [sv], [{ ...sv, join: 1 }], ['2026-12-17', '2026-12-18'], ['2026-12-17', '2026-12-17'],
    [N.nights.map((x) => x.date)], [N], [night, N.place], [night], [5, N.range], [night.payRatioMax, night, N.nights], [39.7],
    [5, '성수카페거리', 56, 24], ['성수카페거리', 56, 24], ['2026-12-15', 55, 24], [30], [270], ['붐빔'], [1, 4], [8, 16],
    ['성수카페거리', '연남동', '혜화역'], ['출처', '기간'], ['0원'], ['6,954원'], [{ promised: 10, came: 3 }, 10]
  ];
  const out = [];
  const fns = [];
  const walk = (x, at) => {
    if (typeof x === 'string') out.push([at, x]);
    else if (Array.isArray(x)) x.forEach((y, i) => walk(y, at + '[' + i + ']'));
    else if (typeof x === 'function') fns.push([at, x]);
    else if (x && typeof x === 'object') for (const k of Object.keys(x)) walk(x[k], at + '.' + k);
  };
  walk(A.copy, 'copy');
  const cold = [];
  for (const [at, f] of fns) {
    let good = false;
    for (const args of samples) {
      let r;
      try { r = f(...args); } catch (e) { continue; }
      const before = out.length;
      walk(r, at + '(' + args.length + ')');
      const made = out.slice(before).map((p) => p[1]);
      if (made.length && made.every((s) => !/undefined|NaN|\[object/.test(s))) good = true;
    }
    if (!good) cold.push(at);
  }
  // 함수마다 적어도 한 번은 제대로 된 문구를 만들었다 (못 만든 함수는 이 시험이 보지 못한 것이다)
  assert.deepEqual(cold, []);
  assert.ok(out.length > 400, '문구 ' + out.length + '개');
  const banned = ['약속', '갈게요', '확정', '최초', '유일', '손익분기', '완화', '분산', '협약', '제휴', 'MOU', '실시간으로',
    '전환율', '입증', '증명', 'ROI', 'TAM', 'B2G', 'B2C', 'PoC', '죄수의 딜레마', '100%'];
  // '노쇼'는 이제 써도 된다 (FACTS_ADD A16)
  const bad = [];
  for (const [at, s] of out) for (const w of banned) if (s.includes(w)) bad.push(at + ': ' + w + ' in ' + s);
  assert.deepEqual(bad, []);
  // 손님이 누르는 단추의 말 (FACTS_RULES A9)
  const g = A.copy.guest;
  assert.equal(g.go, '예약하기');
  assert.equal(g.goTo('카페 A'), '카페 A 예약하기');
  assert.equal(g.promised('카페 A'), '카페 A에 예약했어요');
  assert.equal(g.cancel, '예약 취소');
  assert.equal(g.move, '여기로 바꾸기');
  assert.equal(g.title, '예약이 모인 밤에만 함께 늦게 여는 가게들');
  assert.deepEqual(A.copy.timeline.map((s) => s.time + ' ' + s.name), ['16시 조건', '17시부터 예약', '20시 30분 결과', '다음 날 보고서']);
  assert.equal(A.copy.result.effect(0, 5), '신청 전후, 연장 조건을 채운 가게 0곳 → 5곳');
  assert.equal(A.copy.result.other, '다른 가게에 예약했다면?');
  assert.equal(A.copy.other.title('카페 D', 0), '카페 D에 예약했다면 한 곳도 못 열어요');
  assert.equal(A.copy.result.more, '손님 한 명이 더 예약했다면?');
  assert.equal(A.copy.judge.shortPledges(3), '예약 3건 부족');
  assert.equal(A.copy.scene.miss(3), '3명 부족');
  assert.equal(A.copy.together.pledges + ' ' + 2 + A.copy.together.pledgesUnit, '예약 2건');
  assert.deepEqual([A.copy.report.path.promised, A.copy.report.path.came, A.copy.buyer.came], ['예약한 사람', '다녀간 손님', '예약하고 온 사람']);
  assert.match(g.rules, /무료예요\. 자리를 맡아 두는 예약은 아니고, 오늘 밤 가겠다는 표시예요\. 한 사람이 한 곳만 예약하고/);
  assert.equal(A.copy.intro.diff[0], '신청은 한 곳에만 해요. 가게마다 신청 인원과 함께 열 이웃 수가 맞아야 영업을 연장해요.');
});

test('화면 파일과 README에 예전 단추 말과 예전 낱말이 없다', () => {
  for (const f of SCREEN.concat(['README.md'])) {
    const t = read(f);
    for (const w of ['갈게요', '약속', '확정']) assert.ok(!t.includes(w), f + ': ' + w);
  }
});

test('손님이 직접 신청한 가게와 나머지 가게의 인원을 구분한다', () => {
  const g = A.copy.guest;
  assert.equal(g.guestChosen('카페 A', 4), '카페 A에만 신청했어요. 이웃 4곳도 인원이 모였어요.');
  assert.equal(g.guestNear('카페 A', 1, 4), '카페 A는 1명 더 필요해요. 이웃 4곳은 인원이 모였어요.');
  assert.equal(g.guestNear('소품점 L', 3, 6), '소품점 L은 3명 더 필요해요. 이웃 6곳은 인원이 모였어요.');
  assert.match(A.copy.noshow.firstGuest(10,4), /1\/10.*9명.*이웃 4곳.*20:30/);
});
