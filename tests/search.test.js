// 손님 첫 화면의 찾기(FACTS_RULES A12): 순서 규칙, 맞는 가게, 가상 가게의 후기 값, 친구에게 알리기의 말이 사실인지 본다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const f of ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'search']) require('../js/' + f + '.js');
const A = globalThis.Alley;
const S = A.search;
const L = A.alley;
const ROOT = path.join(__dirname, '..');

const guestAt = (r) => L.setRole(L.create(A.place.make(0, 0, r)), 'guest');
const first = () => L.setRole(L.create(), 'guest');
const listOf = (st, v) => S.entries(L.recommend(st, v || 'me'));
const ids = (list) => (list ? list.map((s) => s.id) : list);

test('빈 말은 null, 맞는 가게가 없으면 빈 목록', () => {
  const list = listOf(first());
  assert.equal(S.rank(list, ''), null);
  assert.equal(S.rank(list, '   '), null);
  assert.equal(S.rank(list, undefined), null);
  assert.deepEqual(S.rank(list, '자동차'), []);
});

test('점수 = n/(n+20) x r + 20/(n+20) x m', () => {
  assert.equal(S.PRIOR, 20);
  assert.ok(Math.abs(S.score(20, 5, 3) - 4) < 1e-12);
  assert.ok(Math.abs(S.score(0, 5, 3) - 3) < 1e-12);
  // 후기가 적으면 별점이 높아도 평균 쪽으로 끌려 내려간다
  assert.ok(S.score(5, 4.9, 4.4) < S.score(200, 4.6, 4.4));
});

test('처음 범위의 순서: 커피는 카페 A가 맨 앞, 추천하는 여섯 태그는 저마다 두 곳 이상', () => {
  const list = listOf(first());
  assert.equal(list.length, 8);
  assert.deepEqual(ids(S.rank(list, '커피')), ['A', 'D', 'H']);
  assert.deepEqual(ids(S.rank(list, '디저트')), ['B', 'E']);
  assert.deepEqual(ids(S.rank(list, '소품')), ['C', 'G']);
  assert.deepEqual(ids(S.rank(list, '조용한 곳')), ['A', 'H', 'E', 'G']);
  for (const w of A.copy.search.words) assert.ok(S.rank(list, w).length >= 2, w);
  // 카페 H는 별점이 가장 높아도(4.8) 후기가 12개뿐이라 후기 212개인 카페 D 뒤에 온다
  const h = list.find((s) => s.id === 'H');
  assert.ok(list.every((s) => s.rating <= h.rating));
});

test('커피는 어느 범위에서나 카페 A가 맨 앞이다', () => {
  for (let r = 50; r <= 500; r += 50) {
    const out = S.rank(listOf(guestAt(r)), '커피');
    assert.equal(out[0].id, 'A', 'r=' + r);
  }
});

test('띄어쓰기와 대소문자를 보지 않고, 이름, 업종, 찾는 말에서 찾는다. 한 글자도 된다', () => {
  const list = listOf(first());
  assert.deepEqual(ids(S.rank(list, '조용한곳')), ids(S.rank(list, '조용한 곳')));
  assert.deepEqual(ids(S.rank(list, ' 커 피 ')), ['A', 'D', 'H']);
  assert.deepEqual(ids(S.rank(list, '카페 a')), ['A']);
  assert.deepEqual(ids(S.rank(list, '카페A')), ['A']);
  assert.deepEqual(ids(S.rank(list, '식당')), ['F']);
  assert.deepEqual(ids(S.rank(list, '빵')), ['B']);
  assert.deepEqual(ids(S.rank(list, '꽃')), []);
  // 나뉜 말이 저마다 어딘가에 맞으면 맞는다
  assert.deepEqual(ids(S.rank(list, '조용한 커피')), ['A', 'H']);
});

test('같은 점수면 후기가 많은 가게, 그다음 조건까지 덜 모자란 가게가 먼저', () => {
  const mk = (id, reviews, rating, missing) => ({ id, name: '가게 ' + id, kind: '카페', words: ['커피'], reviews, rating, missing });
  // 별점이 모두 같으면 점수가 같다
  assert.deepEqual(ids(S.rank([mk('A', 10, 4.5, 0), mk('B', 30, 4.5, 0), mk('C', 20, 4.5, 0)], '커피')), ['B', 'C', 'A']);
  assert.deepEqual(ids(S.rank([mk('A', 30, 4.5, 3), mk('B', 30, 4.5, 1), mk('C', 30, 4.5, 2)], '커피')), ['B', 'C', 'A']);
  // 값이 없는 가게는 빼고, 받은 목록은 바꾸지 않는다
  const given = [mk('A', 10, 4.5, 0), { id: 'X', name: 'X', words: ['커피'] }];
  const copy = JSON.stringify(given);
  assert.deepEqual(ids(S.rank(given, '커피')), ['A']);
  assert.equal(JSON.stringify(given), copy);
});

test('가상 가게의 값: 후기 12~240개, 별점 4.1~4.8, 찾는 말 3~5개, 서로 같은 가게가 없다', () => {
  const all = Object.keys(A.place.REVIEWS);
  const shopIds = A.place.shops(A.place.make(0, 0, 500)).map((s) => s.id);
  assert.deepEqual(all.slice().sort(), shopIds.slice().sort());
  const seen = new Set();
  for (const id of all) {
    const r = A.place.REVIEWS[id];
    assert.ok(Number.isInteger(r.n) && r.n >= 12 && r.n <= 240, id);
    assert.ok(r.r >= 4.1 && r.r <= 4.8 && Math.round(r.r * 10) === r.r * 10, id);
    assert.ok(r.words.length >= 3 && r.words.length <= 5, id);
    const key = r.n + '|' + r.r + '|' + r.words.join(',');
    assert.ok(!seen.has(key), id);
    seen.add(key);
  }
  assert.equal(new Set(all.map((id) => A.place.REVIEWS[id].n)).size, all.length, '후기 수가 모두 다르다');
});

test('찾는 말이 없으면 matches()는 null, 있으면 맞는 가게의 id를 순서대로', () => {
  const st = first();
  S.sync(st, { canPlace: true, word: '', visitor: 'me' });
  assert.equal(S.matches(), null);
  S.sync(st, { canPlace: true, word: '커피', visitor: 'me' });
  assert.deepEqual(S.matches(), ['A', 'D', 'H']);
  S.sync(st, { canPlace: true, word: '자동차', visitor: 'me' });
  assert.deepEqual(S.matches(), []);
  // 첫 화면이 아니면(방의 휴대폰, 사장님, 결과) 찾기는 없다
  S.sync(st, { canPlace: false, word: '커피', visitor: 'me' });
  assert.equal(S.matches(), null);
});

test('친구에게 알리기: 그 수만큼 더 예약하면 정말 열리는 가게에만, 화면에 하나', () => {
  const st = first();
  const rows = L.recommend(st, 'me');
  // 처음 화면(찾는 말도 예약도 없음)에는 없다
  assert.equal(S.shareTarget(st, rows, ''), null);
  // 카페 A는 1명이 모자라고, 1명이 더 예약하면 연다
  assert.equal(S.needFor(st, 'A'), 1);
  assert.ok(L.judge(L.addCrowd(st, 'A', 1)).open.includes('A'));
  // 예약이 다 찼어도 이웃이 모자란 가게는 더 와도 열리지 않으니 보내지 않는다
  assert.equal(S.needFor(st, 'H'), 0);
  const coffee = S.rank(S.entries(rows), '커피');
  assert.deepEqual(S.shareTarget(st, coffee, '커피'), { id: 'A', label: '카페 A', n: 1 });
  // 카페 A에 예약하면 다섯 곳이 열리니 카페 A의 말은 더 쓰지 않는다
  const mine = L.pledge(st, 'me', 'A');
  const t = S.shareTarget(mine, S.rank(S.entries(L.recommend(mine, 'me')), '커피'), '커피');
  assert.equal(t, null);
  // 보내는 말
  assert.equal(A.copy.share.message('카페 A', 1), '카페 A가 1명만 더 예약하면 늦게 열어요. 같이 갈래요?');
  assert.equal(A.copy.share.message('카페 L', 2), '카페 L이 2명만 더 예약하면 늦게 열어요. 같이 갈래요?');
  // 모든 범위에서: 단추가 있으면 그 수를 더한 판정에서 그 가게가 열린다
  for (let r = 50; r <= 500; r += 50) {
    const s = guestAt(r);
    const list = L.recommend(s, 'me');
    for (const w of A.copy.search.words) {
      const got = S.shareTarget(s, S.rank(S.entries(list), w), w);
      if (got) assert.ok(L.judge(L.addCrowd(s, got.id, got.n)).open.includes(got.id), r + ' ' + w);
    }
  }
});

test('정해진 문구 (FACTS_RULES A12)', () => {
  const c = A.copy.search;
  assert.equal(c.placeholder, '찾는 것을 적어 보세요. 예: 디저트');
  assert.equal(c.label, '가게 찾기');
  assert.deepEqual(c.words, ['#술없이2차', '#조용한대화', '#디카페인', '#심야디저트', '#혼자작업', '#감성소품']);
  assert.equal(c.order('커피', 3), '‘커피’에 맞는 가게 3곳 · 후기가 많고 별점이 높은 순서');
  assert.equal(c.order('#디카페인', 3), '‘#디카페인’에 맞는 가게 3곳 · 후기가 많고 별점이 높은 순서');
  assert.equal(c.free, '무료예요. 못 가면 20시 30분 전에 취소해 주세요.');
  assert.equal(c.review(128, 4.7), '후기 128개 · 별점 4.7');
  assert.equal(c.review(41, 4), '후기 41개 · 별점 4.0');
  assert.equal(c.none, '맞는 가게가 없어요. 다른 말로 찾아보세요.');
  assert.equal(c.virtual, '후기와 별점은 가상이에요');
  assert.equal(c.ruleTitle, '순서는 어떻게 정하나요?');
  assert.equal(c.rule, '후기가 많고 별점이 높은 가게가 먼저 나와요. 후기가 몇 개뿐이면 별점이 높아도 뒤로 가요. 후기는 예약하고 다녀간 손님만 쓸 수 있어요. 돈을 받고 순서를 바꾸지 않아요.');
  assert.equal(A.copy.share.button, '친구에게 알리기');
  assert.equal(A.copy.share.copied, '주소를 복사했어요');
  // 쓰지 않기로 한 말이 없다
  const t = fs.readFileSync(path.join(ROOT, 'js/search.js'), 'utf8') + JSON.stringify(A.copy.search) + JSON.stringify(A.copy.share);
  for (const w of ['최초', '유일', '실시간', '노쇼', '확정', '약속', '100%']) assert.ok(!t.includes(w), w);
});

test('index.html이 search.js와 search.css를 같은 번호로 부르고, guest.js보다 먼저 부른다', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const mark = html.match(/js\/guest\.js\?v=(\w+)/)[1];
  assert.ok(html.includes('<script defer src="js/search.js?v=' + mark + '"></script>'));
  assert.ok(html.includes('<link rel="stylesheet" href="css/search.css?v=' + mark + '">'));
  assert.ok(html.indexOf('js/search.js') < html.indexOf('js/guest.js'));
});

// js/main.js를 화면 대신 마지막 보기만 적는 A.ui와 함께 돌린다 (tests/start.test.js와 같은 방법)
function runMain() {
  const vm = require('node:vm');
  const { webcrypto } = require('node:crypto');
  const code = (f) => new vm.Script(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
  const store = new Map();
  const dev = {};
  const ctx = {
    console, JSON, Math, Date, Promise, AbortController, Uint32Array, URLSearchParams, crypto: webcrypto, performance, navigator: {},
    sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    location: { hash: '', pathname: '/', search: '' }, history: { pushState() {}, replaceState() {} },
    setTimeout() { return 0; }, clearTimeout() {}, requestAnimationFrame() { return 0; }, cancelAnimationFrame() {}, addEventListener() {},
    document: { getElementById: () => ({}), addEventListener() {} }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  ['js/brand.js', 'js/copy.js', 'js/engine.js', 'js/suggest.js', 'js/place.js', 'js/alley.js', 'js/decide.js', 'data/map/seongsu.js', 'js/search.js'].forEach((f) => code(f).runInContext(ctx));
  const B = ctx.Alley;
  B.guest = { pick: () => null };
  B.ui = {
    init(root, act) { dev.act = act; return { sceneHost: null }; },
    update(state, view) { dev.state = state; dev.view = JSON.parse(JSON.stringify(view)); return false; },
    tick() {}, focusTitle() {}, announceTitle() {}, announce() {}, setClock() {}, openCard() {}, closeCard() {}, inset: () => ({}), openSources() {}, scrollToReal() {}
  };
  code('js/main.js').runInContext(ctx);
  dev.A = B;
  return dev;
}

test('찾는 말은 첫 화면에서만 바뀌고, 처음부터(발표의 1 키)가 지운다. 지도가 묻는 matches()도 따라간다', () => {
  const d = runMain();
  assert.equal(d.view.word, '');
  d.act.search('커피');
  assert.equal(d.view.word, '커피');
  // 지도는 ctl이 없어도 matches()로 같은 목록을 본다
  d.act.pledge('A');
  assert.deepEqual(Array.from(d.A.search.matches()), ['A', 'D', 'H']);
  d.act.restart();
  assert.equal(d.view.word, '');
  assert.equal(d.A.search.matches(), null);
  // 사장님 화면(16시 조건)에서는 받지 않는다
  d.act.owner();
  d.act.search('커피');
  assert.equal(d.view.word, '');
});

// ---------- FACTS_RULES A15: 여섯 태그 ----------
const A15 = {
  A: ['술없이2차', '조용한대화', '디카페인'], B: ['술없이2차', '심야디저트', '조용한대화'], C: ['술없이2차', '감성소품'],
  D: ['술없이2차', '디카페인', '혼자작업'], E: ['술없이2차', '심야디저트', '조용한대화'], F: ['조용한대화', '술없이2차'],
  G: ['감성소품', '술없이2차'], H: ['조용한대화', '디카페인', '혼자작업']
};

test('A15: 카페 A~H는 A15에 적힌 태그를 꼭 그만큼 갖고, 넓은 범위의 가게도 여섯 태그 가운데서만 갖는다', () => {
  for (const id of Object.keys(A15)) assert.deepEqual(Array.from(A.place.REVIEWS[id].tags), A15[id], id);
  const six = A.copy.search.words.map((w) => w.slice(1));
  for (const id of Object.keys(A.place.REVIEWS)) {
    const t = A.place.REVIEWS[id].tags;
    assert.ok(t.length >= 1 && t.length <= 3, id);
    for (const x of t) assert.ok(six.includes(x), id + ' ' + x);
  }
});

test('A15: 태그를 누르면 그 태그를 가진 가게만, #디카페인은 카페 A, D, H 순서, #조용한대화는 카페 A가 맨 앞', () => {
  const list = listOf(first());
  assert.deepEqual(ids(S.rank(list, '#디카페인')), ['A', 'D', 'H']);
  assert.equal(S.rank(list, '#조용한대화')[0].id, 'A');
  assert.deepEqual(ids(S.rank(list, '#조용한대화')).sort(), ['A', 'B', 'E', 'F', 'H']);
  for (const w of A.copy.search.words) {
    const want = list.filter((s) => s.tags.includes(w.slice(1))).map((s) => s.id).sort();
    assert.deepEqual(ids(S.rank(list, w)).sort(), want, w);
  }
  // 어느 범위에서나 #디카페인의 맨 앞은 카페 A다
  for (let r = 50; r <= 500; r += 50) assert.equal(S.rank(listOf(guestAt(r)), '#디카페인')[0].id, 'A', 'r=' + r);
});

test('A15: 태그는 # 이 있든 없든, 띄어 썼든 같고, 적은 말은 이름, 업종, 찾는 말로도 찾는다', () => {
  const list = listOf(first());
  for (const w of ['디카페인', '#디카페인', ' # 디카 페인 ', '디카페인 ']) {
    assert.deepEqual(ids(S.rank(list, w)), ['A', 'D', 'H'], JSON.stringify(w));
    assert.equal(S.tagOf(w), '#디카페인', JSON.stringify(w));
  }
  assert.equal(S.tagOf('술 없이 2차'), '#술없이2차');
  assert.equal(S.tagOf('커피'), '');
  assert.equal(S.tagOf(''), '');
  // 커피, 디저트, 소품은 더 이상 칩이 아니어도 찾는 말로 남는다
  assert.deepEqual(ids(S.rank(list, '커피')), ['A', 'D', 'H']);
  assert.deepEqual(ids(S.rank(list, '디저트')), ['B', 'E']);
  assert.deepEqual(ids(S.rank(list, '소품')), ['C', 'G']);
  // 태그의 일부만 적어도 태그에서 찾는다
  assert.deepEqual(ids(S.rank(list, '혼자')).sort(), ['D', 'H']);
  assert.deepEqual(S.rank(list, '꽃'), []);
});

test('A15: 줄의 태그는 많아야 셋, 맞은 태그가 앞이고 그 하나만 표시된다. 찾는 말이 없으면 없다', () => {
  const shop = { tags: ['조용한대화', '디카페인', '혼자작업'] };
  assert.deepEqual(S.tagLine(shop, '#디카페인'), [
    { text: '#디카페인', hit: true }, { text: '#조용한대화', hit: false }, { text: '#혼자작업', hit: false }]);
  assert.deepEqual(S.tagLine(shop, '디카페인').map((t) => t.hit), [true, false, false]);
  // 태그가 아닌 말이면 순서는 그대로, 맞은 태그는 없다
  assert.deepEqual(S.tagLine(shop, '커피').map((t) => t.text), ['#조용한대화', '#디카페인', '#혼자작업']);
  assert.ok(S.tagLine(shop, '커피').every((t) => !t.hit));
  // 태그의 일부를 적으면 그 태그가 맞은 태그로 앞에 온다 (혼자 → #혼자작업)
  assert.deepEqual(S.tagLine(shop, '혼자').map((t) => [t.text, t.hit]), [['#혼자작업', true], ['#조용한대화', false], ['#디카페인', false]]);
  assert.deepEqual(S.tagLine({ tags: ['술없이2차', '심야디저트'] }, '디저트').map((t) => t.hit), [true, false]);
  assert.equal(S.tagLine({ tags: ['a', 'b', 'c', 'd'] }, 'x').length, 3);
  assert.deepEqual(S.tagLine({}, '#디카페인'), []);
  // entries()가 줄에 태그를 붙인다
  const a = listOf(first()).find((s) => s.id === 'A');
  assert.deepEqual(Array.from(a.tags), A15.A);
});

test('A15: 결과 위의 한 줄은 # 을 붙인 태그를 따옴표 안에 쓴다 (# 없이 적어도)', () => {
  const c = A.copy.search;
  // head()는 화면 부품이라 여기서는 같은 식을 본다: tagOf(말) || 말
  for (const w of ['#디카페인', '디카페인']) assert.equal(c.order(S.tagOf(w) || S.clean(w), 3), '‘#디카페인’에 맞는 가게 3곳 · 후기가 많고 별점이 높은 순서');
  assert.equal(c.order(S.tagOf('커피') || S.clean('커피'), 3), '‘커피’에 맞는 가게 3곳 · 후기가 많고 별점이 높은 순서');
});

test('친구에게 알리기 단추는 예약 단추의 클래스(btn-row)를 쓰지 않는다. data-k=share는 그대로', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/search.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes("'data-k': 'share'"));
  assert.ok(line, 'share button line');
  assert.match(line, /class: 'btn btn-share'/);
  assert.ok(!/btn-row/.test(line));
  const css = fs.readFileSync(path.join(ROOT, 'css/search.css'), 'utf8');
  assert.match(css, /\.btn-share \{[^}]*min-height: var\(--tap\)/);
});

test('목록의 줄은 예약 9/10명, 지도의 이름표에 쓰는 짧은 글은 9/10명 그대로', () => {
  const g = A.copy.guest;
  assert.equal(g.count(9, 10, true), '예약 9/10명');
  assert.equal(g.count(12, 10, true), '예약 12명');
  assert.equal(g.count(9, 10), '9/10명');
  assert.equal(g.count(10, 10), '10명');
  const src = fs.readFileSync(path.join(ROOT, 'js/guest.js'), 'utf8');
  assert.ok(src.includes('g.count(x.count, x.m, true)'));
});

test('큰 단추가 예약하는 단추일 때만 그 아래 무료라는 한 줄이 있다. 예약하면 결과 보기 단추와 함께 사라진다', () => {
  // guest.js의 bar()는 화면 부품(A.dom)이 있어야 돌아서 규칙을 글에서 본다. 그리는 일은 ui.js의 .bar-note다
  const src = fs.readFileSync(path.join(ROOT, 'js/guest.js'), 'utf8');
  assert.equal((src.match(/main: A\.together\.goButton\(best, act\), note: freeNote\(\)/g) || []).length, 2);
  assert.ok(src.includes("if (mine) return { status: meterOf(st, view), main: { text: g.judge, run: act.judge } };"));
});

test('예약한 뒤 읽어 주는 말은 카페 A에 예약했어요', () => {
  const d = runMain();
  const said = [];
  d.A.ui.announce = (t) => said.push(t);
  d.act.pledge('A');
  assert.ok(said.includes('카페 A에 예약했어요'), JSON.stringify(said));
});
