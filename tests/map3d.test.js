// 3D 지도: 단계와 빛, 평면 지도로 돌아가는 판단, 이름표의 상태, index.html의 순서를 브라우저 없이 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
globalThis.Alley = globalThis.Alley || {};
const S = require('../js/scene3d.js');

test('단계마다 빛이 정해져 있다: 16시, 17시부터, 20시 30분, 다음 날', () => {
  assert.equal(S.lightOf('intro'), 'day16');
  assert.equal(S.lightOf('condition'), 'day16');
  assert.equal(S.lightOf('pledge'), 'gold17');
  assert.equal(S.lightOf('result'), 'night');
  assert.equal(S.lightOf('report'), 'morning');
  assert.equal(S.lightOf('모르는 단계'), 'day16');
  // DESIGN_SPEC 6의 표
  assert.deepEqual([S.LIGHT.day16.ground, S.LIGHT.day16.road, S.LIGHT.day16.roof, S.LIGHT.day16.wall], ['#E6E0D5', '#F4F0E8', '#FAF7F1', '#D8CFC1']);
  assert.deepEqual([S.LIGHT.gold17.ground, S.LIGHT.gold17.wall], ['#DDD1BF', '#CBB99F']);
  assert.deepEqual([S.LIGHT.night.ground, S.LIGHT.night.road, S.LIGHT.night.roof, S.LIGHT.night.wall], ['#16181C', '#22252B', '#2A2D33', '#1B1D22']);
  assert.deepEqual([S.LIGHT.morning.ground, S.LIGHT.morning.roof], ['#E3E7EB', '#FAFBFC']);
  assert.equal(S.LIGHT.night.shadow, null);
  assert.equal(S.LIGHT.night.night, 1);
});

test('해는 그림자가 건물 높이의 세 배를 넘지 않을 만큼 높다', () => {
  ['day16', 'gold17', 'morning'].forEach((k) => {
    const len = 1 / Math.tan((S.LIGHT[k].el * Math.PI) / 180);
    assert.ok(len <= 3, k + ': ' + len.toFixed(2));
  });
});

test('빛을 거꾸로 셈하면 바닥과 지붕이 표의 색이 되고 반사율은 1을 넘지 않는다', () => {
  const lin = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  Object.keys(S.LIGHT).forEach((k) => {
    const s = S.solve(k);
    const el = (s.el * Math.PI) / 180;
    // 위를 보는 면: 반사율 x (하늘빛 + 햇빛 sin(el))
    ['ground', 'road', 'roof'].forEach((part) => {
      const want = lin(S.LIGHT[k][part]);
      s.mat[part].forEach((a, i) => {
        const got = a * (s.sky[i] + s.sun[i] * Math.sin(el));
        assert.ok(Math.abs(got - want[i]) < 1e-6, k + ' ' + part);
        assert.ok(a <= 0.93 && a >= 0, k + ' ' + part + ' ' + a);
      });
    });
    s.mat.wall.forEach((a) => assert.ok(a <= 0.93 && a >= 0));
  });
});

test('빛이 바뀌는 곡선은 cubic-bezier(.45,0,.2,1)이고 1200ms, 가게 불은 80ms 간격으로 300ms', () => {
  const e = S.bezier(0.45, 0, 0.2, 1);
  assert.equal(e(0), 0);
  assert.equal(e(1), 1);
  assert.ok(e(0.25) < 0.25 && e(0.75) > 0.75, '천천히 시작해서 천천히 끝난다');
  for (let x = 0; x < 1; x += 0.05) assert.ok(e(x + 0.05) >= e(x) - 1e-9);
  assert.equal(S.LIGHT_MS, 1200);
  assert.equal(S.LAMP_GAP, 80);
  assert.equal(S.LAMP_MS, 300);
});

test('3D를 쓸 수 없으면 평면 지도로 간다', () => {
  const gpu = { flag: '', three: true, webgl2: true, renderer: 'ANGLE (NVIDIA, D3D11)' };
  assert.equal(S.decide(gpu), '');
  assert.equal(S.decide(Object.assign({}, gpu, { flag: '2d' })), 'flag');
  assert.equal(S.decide(Object.assign({}, gpu, { three: false })), 'no-three');
  assert.equal(S.decide(Object.assign({}, gpu, { webgl2: false })), 'no-webgl2');
  assert.equal(S.decide(Object.assign({}, gpu, { renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))' })), 'software-renderer');
  assert.equal(S.decide(Object.assign({}, gpu, { renderer: 'llvmpipe (LLVM 15.0.7, 256 bits)' })), 'software-renderer');
  assert.equal(S.decide(Object.assign({}, gpu, { renderer: 'Microsoft Basic Render Driver' })), 'software-renderer');
  // ?map=3d는 소프트웨어 그래픽에서도 3D를 쓴다(시험용). WebGL2가 없으면 그래도 평면이다
  assert.equal(S.decide(Object.assign({}, gpu, { flag: '3d', renderer: 'SwiftShader' })), '');
  assert.equal(S.decide(Object.assign({}, gpu, { flag: '3d', webgl2: false })), 'no-webgl2');
});

test('처음 장들이 너무 느리면 평면 지도로 간다', () => {
  assert.equal(S.tooSlow([]), false);
  assert.equal(S.tooSlow(new Array(40).fill(16)), false);
  assert.equal(S.tooSlow(new Array(10).fill(200)), false, '몇 장만으로는 정하지 않는다');
  assert.equal(S.tooSlow(new Array(30).fill(80)), true);
});

test('화질: 넓은 화면과 큰 그림판은 높게, 휴대폰은 낮게. 화소 비율은 2를 넘지 않는다', () => {
  assert.deepEqual(S.tier({ screenW: 1536, screenH: 960, maxTexture: 16384, dpr: 2.5 }), { name: 'high', shadow: 4096, dpr: 2 });
  assert.deepEqual(S.tier({ screenW: 390, screenH: 844, maxTexture: 16384, dpr: 3 }), { name: 'low', shadow: 2048, dpr: 2 });
  assert.equal(S.tier({ screenW: 1920, screenH: 1080, maxTexture: 4096, dpr: 1 }).name, 'low');
});

test('index.html은 three.js와 scene3d.js를 js/city.js와 js/map.js보다 먼저 부른다', () => {
  const html = read('index.html');
  const at = (f) => html.indexOf('src="' + f);
  assert.ok(at('vendor/three-r187.min.js') > 0);
  assert.ok(at('js/scene3d.js') > at('vendor/three-r187.min.js'));
  assert.ok(at('js/city.js') > at('js/scene3d.js'));
  assert.ok(at('js/map.js') > at('js/city.js'));
  assert.ok(fs.existsSync(path.join(ROOT, 'vendor/three-r187.min.js')));
  assert.match(read('vendor/three-LICENSE.txt'), /MIT License[\s\S]*three\.js authors/);
});

test('지도 파일에는 옛 색 이름이 없다', () => {
  ['css/map.css', 'js/map.js', 'js/mapview.js', 'js/city.js', 'js/scene3d.js'].forEach((f) => {
    assert.doesNotMatch(read(f), /--(navy|light|night-0|night-1|on-night-3|eve|late|canvas-deep)\b/, f);
  });
});
