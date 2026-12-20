// 범위를 화면 밖으로 당기면 지도가 저절로 작아진다: 그 빠르기(js/map.js의 pullSpeed)
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/map.js');

const F = 200;
const TOP = M.PULL.top;

test('F 안이나 F에서 6px까지는 지도가 움직이지 않는다', () => {
  assert.equal(M.pullSpeed(120, F, 300, 120), 0);
  assert.equal(M.pullSpeed(F, F, 300, F), 0);
  assert.equal(M.pullSpeed(F + 6, F, 300, F), 0);
  // V의 변에 닿아 있어도 F 안이면 멈춘다
  assert.equal(M.pullSpeed(F - 10, F, 0, F - 10), 0);
  // V가 너무 작으면 하지 않는다
  assert.equal(M.pullSpeed(50, 0, 0, 0), 0);
});

test('멀리 당길수록 빠르고, V의 변에서 8px 안이거나 밖이면 가장 빠르다', () => {
  const a = M.pullSpeed(F + 20, F, 300, F);
  const b = M.pullSpeed(F + 50, F, 300, F);
  assert.ok(a > 0 && b > a);
  assert.equal(M.pullSpeed(F + 6 + 0.35 * F, F, 300, F), TOP);
  assert.equal(M.pullSpeed(F + 400, F, 300, F), TOP);
  assert.equal(M.pullSpeed(F + 10, F, 8, F), TOP);
  assert.equal(M.pullSpeed(F + 10, F, -30, F), TOP);
  // 변에서 24px이면 절반
  assert.ok(Math.abs(M.pullSpeed(F + 7, F, 24, F) - TOP / 2) < 0.05);
});

test('휴대폰: 손잡이를 F 밖에서 눌러도 누른 자리에서 6px 넘게 밖으로 당겨야 시작한다', () => {
  // 손잡이가 화면 왼쪽 변 가까이에 있어 처음부터 빠른 자리다. 누른 자리 그대로면 0
  assert.equal(M.pullSpeed(F + 4, F, 2, F + 4), 0);
  assert.equal(M.pullSpeed(F + 10, F, 2, F + 4), 0);
  assert.equal(M.pullSpeed(F + 11, F, 2, F + 4), TOP);
  // 손잡이의 잡는 자리 끝(F + 22)을 누르고 떨리거나 옆으로 밀어도 시작하지 않는다
  assert.equal(M.pullSpeed(F + 20, F, 0, F + 22), 0);
  assert.equal(M.pullSpeed(F + 28, F, 0, F + 22), 0);
  // 아주 밖에서 눌러도 누른 자리에서 6px을 넘어야 한다
  assert.equal(M.pullSpeed(F + 46, F, 0, F + 40), 0);
  assert.equal(M.pullSpeed(F + 47, F, 0, F + 40), TOP);
  // 시작한 뒤로는(from 0) F에서 잰다
  assert.equal(M.pullSpeed(F + 20, F, 0, 0), TOP);
});
