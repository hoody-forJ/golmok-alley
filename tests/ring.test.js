// 범위 원: 손가락으로 지도를 밀다가 원의 선에 닿아도 범위(그리고 예약 수)가 바뀌지 않는다. 손가락은 왼쪽 손잡이로만 바꾼다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('손가락은 손잡이에서만 범위를 바꾸고, 마우스는 가장자리 어디나 그대로다', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'map.js'), 'utf8');
  const body = src.slice(src.indexOf('function onEdge('), src.indexOf('function down('));
  assert.ok(body.length > 0);
  // 손가락: 손잡이(원의 왼쪽 끝, px - r) 둘레만
  assert.match(body, /pointerType !== 'mouse'\) return Math\.hypot\([^;]*px - ring\.r \* cam\.s[^;]*< 26;/);
  // 마우스: 가장자리에서 10px
  assert.match(body, /const grip = 10;/);
});
