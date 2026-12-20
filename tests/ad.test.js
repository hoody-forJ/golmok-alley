// 예시 광고 (FACTS_ADD A18): 한 가게의 줄만 조금 더 크게 보인다. 순서와 수를 바꾸지 않고, 값을 적지 않는다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('../js/copy.js');
const ad = require('../js/ad.js');
const A = globalThis.Alley;
const ROOT = path.join(__dirname, '..');

test('광고 가게는 디저트 E 하나뿐이다', () => {
  assert.equal(ad.SHOP, 'E');
  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].filter(ad.isAd), ['E']);
  assert.equal(ad.isAd(undefined), false);
});

test('줄을 꾸미기만 한다: 목록에 줄을 더하거나 옮기는 코드가 없다', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/ad.js'), 'utf8');
  assert.ok(!/insertBefore|\.sort\(|\.splice\(|\.reverse\(|createElement\('li'\)|h\('li'/.test(src));
  // 목록 위에 따로 서는 카드는 없다
  const guest = fs.readFileSync(path.join(ROOT, 'js/guest.js'), 'utf8');
  assert.ok(!/A\.ad\.card/.test(guest));
  assert.ok(/A\.ad\.row\(el, x\)/.test(guest));
});

test('광고 문구는 정해진 말이고 값이 없다', () => {
  const c = A.copy.ad;
  assert.equal(c.chip, '광고 · 예시');
  assert.equal(c.offer, '밤 10시 이후 음료와 함께 주문하면 쿠키 하나를 더 드려요 (예시)');
  assert.equal(c.note, '실제 광고가 아닌 예시예요. 가게 순서는 후기와 별점, 거리로만 정해요.');
  assert.equal(c.owner, '가게가 원하면 목록에서 조금 더 크게 보여 줄 수 있어요. 순서는 바뀌지 않아요. 값은 시범 운영 뒤에 정해요.');
  for (const t of [c.chip, c.offer, c.note, c.owner]) assert.ok(!/\d\s*원|₩|\d+,\d{3}/.test(t), t);
});

test('광고 줄의 모양은 정해 둔 색과 크기만 쓴다', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/ad.css'), 'utf8');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|gradient/.test(css));
  assert.ok(/\.row\.is-ad/.test(css));
});
