// 틀(패널, 휴대폰의 아래 판, 지도 단추, 초점)의 약속을 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ui = require('../js/ui.js');
const CSS = ['css/tokens.css', 'css/app.css', 'css/panel.css', 'css/room.css', 'css/map.css', 'css/report.css'];

test('판이 설 자리: 놓은 키와 빠르기로 가장 가까운 자리를 고른다', () => {
  const three = [['peek', 456], ['half', 633], ['full', 788]];
  assert.equal(ui.sheetStop(three, 470, 0), 'peek');
  assert.equal(ui.sheetStop(three, 600, 0), 'half');
  assert.equal(ui.sheetStop(three, 760, 0), 'full');
  // 위로 튕기면 한 자리 넘어서까지 간다, 아래로 튕기면 낮게
  assert.equal(ui.sheetStop(three, 500, 2), 'full');
  assert.equal(ui.sheetStop(three, 740, -2), 'peek');
  // 천천히 놓으면 빠르기는 거의 보태지 않는다
  assert.equal(ui.sheetStop(three, 560, 0.1), 'half');
  // 끝을 넘어 당겼다 놓으면 그 끝으로 돌아온다
  assert.equal(ui.sheetStop(three, 420, -0.3), 'peek');
  assert.equal(ui.sheetStop(three, 820, 0.3), 'full');
});

test('판이 설 자리: 손잡이를 누르면 낮게와 위를 오간다', () => {
  const three = [['peek', 456], ['half', 633], ['full', 788]];
  const two = [['peek', 600], ['full', 788]];
  assert.equal(ui.sheetStop(three, 456, 0, 'peek'), 'half');
  assert.equal(ui.sheetStop(three, 633, 0, 'half'), 'peek');
  assert.equal(ui.sheetStop(three, 788, 0, 'full'), 'peek');
  assert.equal(ui.sheetStop(two, 600, 0, 'peek'), 'full');
  assert.equal(ui.sheetStop([['peek', 500]], 500, 0, 'peek'), 'peek');
  assert.equal(ui.sheetStop([], 500, 0), 'peek');
});

test('판의 움직임: 손잡이는 포인터를 붙잡고, 목록은 판과 다투지 않으며, 움직임을 줄이면 바로 선다', () => {
  const js = read('js/ui.js');
  assert.match(js, /setPointerCapture/);
  assert.match(js, /prefers-reduced-motion: reduce/);
  // 목록이 맨 위일 때만 판을 끌어내린다
  assert.match(js, /scrollTop <= 0/);
  const css = read('css/app.css');
  assert.match(css, /\.sheet-grip\s*\{[^}]*touch-action:\s*none/);
  assert.match(css, /\.panel\[data-sheet="full"\]/);
  assert.match(css, /\.panel\[data-sheet="half"\]/);
});

test('스크롤은 조용하다: 얇은 막대, 휴대폰은 막대 없이 흐림, 넓은 화면은 막대 자리를 비워 둔다', () => {
  const css = read('css/app.css');
  assert.match(css, /\.panel-scroll\s*\{[^}]*scrollbar-width:\s*thin/);
  assert.match(css, /\.panel-scroll\[data-more\]\s*\{[^}]*mask-image/);
  assert.match(css, /scrollbar-gutter:\s*stable/);
  assert.match(css, /\.panel-scroll, \.stage > \.card\[data-place="sheet"\] \{ scrollbar-width: none; \}/);
  assert.match(read('js/ui.js'), /'data-more'/);
});

test('지도 단추는 어느 너비에서나 그림 하나와 이름(aria-label, title)뿐이다', () => {
  const js = read('js/ui.js');
  assert.doesNotMatch(js, /map-word/);
  const tool = js.match(/const tool = \(kind, label, run\) => h\('button', \{([^}]*)\}/);
  assert.ok(tool, 'tool()이 있다');
  assert.match(tool[1], /'aria-label': label/);
  assert.match(tool[1], /title: label/);
  for (const name of ['mapStation', 'mapHere', 'mapReset']) assert.match(js, new RegExp('const ' + name + ' = tool\\('));
  const map = read('css/map.css');
  assert.match(map, /\.map-btn \{[^}]*width: 40px; height: 40px;/);
  // 누르는 자리 44px: 2px씩 넓히고, 단추 사이는 8px이라 이웃과 겹치지 않는다
  assert.match(map, /\.map-btn::before \{ content: ""; position: absolute; inset: -2px; \}/);
  assert.match(map, /\.map-tools \{[^}]*gap: 8px/);
});

test('transition: all은 어디에도 없고, 움직임을 줄이는 설정을 따른다', () => {
  for (const f of CSS) assert.doesNotMatch(read(f), /transition\s*:\s*all\b/, f);
  for (const f of ['css/app.css', 'css/map.css', 'css/room.css']) assert.match(read(f), /prefers-reduced-motion: reduce/, f);
});

test('초점 고리는 한 가지: 2px 선, 2px 띄움', () => {
  const css = read('css/app.css');
  assert.match(css, /:focus-visible \{ outline: 2px solid var\(--text\); outline-offset: 2px; \}/);
  assert.match(read('css/map.css'), /\.map-btn:focus-visible \{ outline: 2px solid var\(--ink\); outline-offset: 2px; \}/);
  // Esc는 판, 큰 QR, 펴 둔 내용을 닫는다
  const js = read('js/ui.js');
  assert.match(js, /e\.key !== 'Escape'/);
  assert.match(js, /closest\('details\[open\]'\)/);
});

test('밤 바탕의 불빛 글자는 불빛색이다', () => {
  assert.match(read('css/app.css'), /\.app\[data-phase="result"\] \.round-ok\.is-lit, \.on-night \.round-ok\.is-lit \{ color: var\(--lamp\); \}/);
});

test('QR 방: 스크립트가 옮긴 제목 포커스에는 고리가 없고, QR 위에는 흐림이 걸리지 않는다', () => {
  const room = read('css/room.css');
  // 밤 판의 고리 규칙은 tabindex=-1 제목을 빼고 건다 (무대 키로 넘겨도 제목에 상자가 생기지 않게)
  assert.match(room, /\.screen-together\) \.panel :focus-visible:not\(\[tabindex="-1"\]\)/);
  assert.doesNotMatch(room, /\.screen-together\) \.panel :focus-visible \{/);
  // 판 끝에서 잘린 QR은 흐리지 않는다 (찍을 수 있어야 한다)
  assert.match(room, /\.screen-together\) \.panel-scroll\[data-more\] \{[^}]*mask-image: none/);
});
