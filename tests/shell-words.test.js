// 패널, 지도 카드, 발표 키, 보고서 틀의 파일에 옛 말(A9, A10)이 남지 않았는지, 그리고 이 틀이 지키는 몇 가지를 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const FILES = ['js/ui.js', 'js/present.js', 'css/app.css', 'css/panel.css', 'css/room.css', 'css/report.css'];
// 서비스 이름은 말이 아니라 이름이라 뺀다. 이름은 js/brand.js 한 곳에서만 가져온다
const NAME = new RegExp(require('../js/brand.js').name, 'g');
const OLD = ['약속', '갈게요', '점등', '켜져요', '방문율', '판정', '연장', '매장', '입력값'];

test('옛 말이 틀의 파일 어디에도 없다 (설명 줄 포함)', () => {
  for (const f of FILES) {
    const t = read(f).replace(NAME, '');
    for (const w of OLD) assert.ok(!t.includes(w), f + ' 안에 "' + w + '"');
  }
});

test('사장님 상한 안내와 기록이 없을 때의 줄은 쉬운 말이다', () => {
  const ui = read('js/ui.js');
  assert.match(ui, /'온 비율 '/);
  assert.match(ui, /넣은 값을 확인하거나/);
  assert.match(ui, /'가상 골목 · 늦게 연 가게 ' \+ n\.openCount \+ '곳 · 예약 ' \+ n\.pledgesTotal \+ '건'/);
});

test('두 번 누름을 막는 동안에도 단추는 눌리거나 꺼진 모양이 아니고 크기도 그대로다', () => {
  const css = read('css/app.css');
  const rule = css.match(/\.btn\[data-held\]\s*\{([^}]*)\}/);
  assert.ok(rule, 'data-held 규칙');
  assert.match(rule[1], /transform:\s*none/);
  assert.match(rule[1], /opacity:\s*1/);
  assert.ok(!/\.btn\[data-held\][^{:]*\{[^}]*scale\(/.test(css), 'data-held에 scale이 없다');
});

test('지도 카드: 친구에게 알리기는 예약 단추 바로 뒤에 하나, 이 가게에만', () => {
  const ui = read('js/ui.js');
  assert.match(ui, /A\.search\.shareButton\(\)/);
  assert.match(ui, /cond, go, share \? share\.el : null, crowdFold/);
  assert.match(ui, /recommend\(state, view\.visitor\)\.filter\(\(d\) => d\.id === id\)/);
  assert.match(ui, /A\.search\.shareTarget\(state, rows, ''\)/);
  // class가 아니라 data-k로 꾸민다
  assert.match(read('css/app.css'), /\.card \[data-k="share"\]/);
});

test('작은 폰의 비교 칸 값과 보고서 머리의 두 칸은 한 줄이다', () => {
  const panel = read('css/panel.css');
  assert.match(panel, /@media \(max-width: 359\.98px\) \{\s*\.vs-count \{ font-size: var\(--fs-20\); white-space: nowrap; \}/);
  const rp = read('css/report.css');
  assert.match(rp, /minmax\(min\(100%, 7\.5em\), 1fr\)/);
});
