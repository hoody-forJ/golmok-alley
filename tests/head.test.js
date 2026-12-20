// index.html의 머리(제목, 설명, 공유 미리보기, 아이콘, noscript)가 brand.js와 copy.js의 글과 같은지 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const brand = require('../js/brand.js');
const copy = require('../js/copy.js');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// <meta name="..." content="..."> 또는 <meta property="..." content="...">
function meta(key) {
  const re = new RegExp('<meta\\s+(?:name|property)="' + key.replace(/[.:]/g, '\\$&') + '"\\s+content="([^"]*)"\\s*>', 'i');
  const m = head.match(re);
  return m ? decode(m[1]) : null;
}
function links(rel) {
  const out = [];
  const re = /<link\s+([^>]*)>/gi;
  let m;
  while ((m = re.exec(head))) {
    const attrs = {};
    m[1].replace(/([a-z-]+)="([^"]*)"/gi, (all, k, v) => { attrs[k.toLowerCase()] = v; return all; });
    if (attrs.rel === rel) out.push(attrs);
  }
  return out;
}

test('제목은 brand.title이다', () => {
  const m = head.match(/<title>([^<]*)<\/title>/);
  assert.ok(m, '<title>이 있다');
  assert.equal(decode(m[1]), brand.title);
});

test('공유 미리보기 제목과 앱 이름은 brand.js에서 온다', () => {
  assert.equal(meta('og:title'), brand.title);
  assert.equal(meta('og:site_name'), brand.name);
  assert.equal(meta('application-name'), brand.name);
  assert.equal(meta('apple-mobile-web-app-title'), brand.name);
});

test('설명은 처음 화면의 본문 그대로다', () => {
  assert.equal(meta('description'), copy.intro.body);
  assert.equal(meta('og:description'), copy.intro.body);
});

test('공유 미리보기 그림은 전체 주소이고, 파일이 1200x630이다', () => {
  const base = meta('og:url');
  assert.match(base, /^https:\/\/[a-z0-9.-]+(?:\/[a-z0-9._-]+)*\/$/, '주소는 https로 시작하고 /로 끝난다');
  assert.equal(meta('og:image'), base + 'og.png');
  const png = fs.readFileSync(path.join(root, 'og.png'));
  assert.equal(png.readUInt32BE(16), Number(meta('og:image:width')));
  assert.equal(png.readUInt32BE(20), Number(meta('og:image:height')));
  assert.ok(png.length < 1024 * 1024, '1MB보다 작다');
  assert.ok(meta('og:image:alt').length > 10, '그림 설명');
  assert.equal(meta('twitter:card'), 'summary_large_image');
});

test('머리에 서비스 이름이 다른 모양으로 들어가 있지 않다', () => {
  // brand.name이 나오는 곳은 제목, og:title, og:site_name, application-name, apple-mobile-web-app-title 다섯 곳뿐이다
  const count = head.split(brand.name).length - 1;
  assert.equal(count, 5);
});

// 머리줄은 이제 종이 바탕(--paper)이다. 브라우저의 위 줄도 같은 색이어야 이어져 보인다
test('theme-color는 머리줄의 종이 색(--paper)이다', () => {
  const tokens = fs.readFileSync(path.join(root, 'css', 'tokens.css'), 'utf8');
  const paper = tokens.match(/--paper:\s*(#[0-9A-Fa-f]{6})/)[1];
  assert.equal(meta('theme-color').toLowerCase(), paper.toLowerCase());
});

test('아이콘 파일이 모두 있다', () => {
  const icons = links('icon').concat(links('apple-touch-icon'));
  assert.ok(icons.some((l) => l.type === 'image/svg+xml'), 'svg 아이콘');
  assert.ok(icons.some((l) => /\.ico$/.test(l.href)), 'Safari와 옛 브라우저를 위한 ico');
  assert.ok(links('apple-touch-icon').length === 1, '홈 화면 아이콘');
  icons.forEach((l) => assert.ok(fs.existsSync(path.join(root, l.href)), l.href + ' 파일'));
  const png = fs.readFileSync(path.join(root, links('apple-touch-icon')[0].href));
  assert.equal(png.readUInt32BE(16), 180, '홈 화면 아이콘은 180px');
  const ico = fs.readFileSync(path.join(root, 'favicon.ico'));
  assert.equal(ico.readUInt16LE(2), 1, 'ico 형식');
});

test('앱 자리에는 빈 틀과 기다리는 글 두 줄만 먼저 그려진다 (머리줄과 표지, 그림 자리, 흰 패널)', () => {
  const start = html.indexOf('<div id="app"');
  assert.ok(start > 0, 'id="app"이 있다');
  // 빈 틀 안에는 div가 없으므로 첫 </div>가 앱 자리의 끝이다
  const shell = html.slice(start, html.indexOf('</div>', start) + 6);
  assert.match(shell, /class="app"/);
  assert.match(shell, /<header class="top"/, '머리줄');
  // 표지는 전구 다섯이 아니라 ㄱ자 골목과 등 하나다 (DESIGN_SPEC 1). 등은 언제나 불빛색이라 켜고 끄는 표시가 없다
  assert.equal((shell.match(/class="mark"/g) || []).length, 1, '표지 하나');
  assert.equal((shell.match(/class="mark-lamp"/g) || []).length, 1, '등 하나');
  assert.doesNotMatch(shell, /class="bulb"/, '옛 전구 다섯은 없다');
  assert.match(shell, /<section class="stage"/, '그림 자리');
  assert.match(shell, /<main class="panel"/, '흰 패널');
  const text = shell.replace(/<[^>]*>/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);
  assert.deepEqual(text, copy.page.boot, '틀의 글은 기다리는 글 두 줄뿐이다');
  // 빠른 인터넷에서 글이 번쩍이지 않게 0.5초 뒤에만 나타난다
  const css = fs.readFileSync(path.join(root, 'css', 'app.css'), 'utf8');
  assert.match(css, /animation: boot-in 200ms ease-out 500ms both/);
  assert.doesNotMatch(shell, /<script/i);
});

test('dvh를 모르는 브라우저도 같은 높이 규칙을 쓴다', () => {
  const css = fs.readFileSync(path.join(root, 'css', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(/:root\s*\{\s*--dvh:\s*1dvh;\s*\}/.test(css), '--dvh는 1dvh다');
  assert.ok(/@supports not \(height: 1dvh\)\s*\{\s*:root\s*\{\s*--dvh:\s*1vh;\s*\}\s*\}/.test(css), 'dvh가 없으면 --dvh는 1vh다');
  // 높이 규칙은 dvh를 직접 쓰지 않고 --dvh로만 쓴다 (정의, @supports 조건, height: 100vh 다음 줄만 예외)
  const direct = css.replace(/--dvh:\s*1dvh/, '').replace(/height:\s*1dvh\)/, '').replace(/height:\s*100vh;\s*height:\s*100dvh;/, '');
  const left = direct.match(/[^\n]*\ddvh[^\n]*/g);
  assert.equal(left, null, 'dvh를 직접 쓴 줄: ' + (left || []).join(' / '));
  // 미디어 조건은 iOS 16도 읽는 min-/max- 꼴이다 (범위 문법 width <= 같은 것은 16.4부터)
  const ranged = css.match(/@media[^{]*[<>][^{]*/g);
  assert.equal(ranged, null, '범위 문법: ' + (ranged || []).join(' / '));
});

test('noscript 한 줄은 copy.js의 문구다', () => {
  const m = html.match(/<noscript>\s*<p[^>]*>([^<]*)<\/p>\s*<\/noscript>/);
  assert.ok(m, '<noscript>가 있다');
  assert.equal(decode(m[1]), copy.page.noscript);
});

test('글꼴 미리 받기는 http와 https에서만 한다 (파일로 열면 콘솔 오류가 나지 않게)', () => {
  // 고정된 preload 줄은 없다. 머리의 작은 스크립트가 주소를 보고 넣는다
  assert.equal(links('preload').length, 0);
  const m = head.match(/<script>\s*\/\/ 글꼴을 미리 받는다[\s\S]*?<\/script>/);
  assert.ok(m, '글꼴 미리 받기 스크립트');
  const code = m[0].replace(/<\/?script>/g, '');
  for (const [protocol, want] of [['https:', 1], ['http:', 1], ['file:', 0]]) {
    const added = [];
    const fake = { createElement: () => ({}), head: { appendChild: (el) => added.push(el) } };
    new Function('location', 'document', code)({ protocol }, fake);
    assert.equal(added.length, want, protocol);
    if (want) {
      assert.deepEqual(added[0], { rel: 'preload', as: 'font', type: 'font/woff', crossOrigin: 'anonymous', href: 'fonts/alley-sans.woff?v=' + added[0].href.split('?v=')[1] });
      assert.match(fs.readFileSync(path.join(root, 'css', 'tokens.css'), 'utf8'), new RegExp(added[0].href.replace(/[.?]/g, '\\$&')));
    }
  }
});

test('파일로 열었을 때 휴대폰이 여는 공개 주소는 og:url과 같다', () => {
  const cfg = require('../js/room-config.js');
  assert.equal(cfg.publicBase, meta('og:url'));
});
