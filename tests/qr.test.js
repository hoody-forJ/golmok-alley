// js/qr.js 검사. 만든 QR을 이 파일 안의 따로 쓴 해독기로 다시 읽는다.
// 해독기는 qr.js의 코드와 표를 하나도 쓰지 않고, 표준(ISO/IEC 18004)의 표를 다른 모양으로 따로 적어 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const qr = require('../js/qr.js');

// ---------- 표준에서 옮긴 값 ----------
// 표 9: 버전별 전체 코드어 수, [L, M, Q, H] 각각 [정정 코드어 합계, 블록 수]
const TABLE9 = {
  1: [26, [[7, 1], [10, 1], [13, 1], [17, 1]]],
  2: [44, [[10, 1], [16, 1], [22, 1], [28, 1]]],
  3: [70, [[15, 1], [26, 1], [36, 2], [44, 2]]],
  4: [100, [[20, 1], [36, 2], [52, 2], [64, 4]]],
  5: [134, [[26, 1], [48, 2], [72, 4], [88, 4]]],
  6: [172, [[36, 2], [64, 4], [96, 4], [112, 4]]],
  7: [196, [[40, 2], [72, 4], [108, 6], [130, 5]]],
  8: [242, [[48, 2], [88, 4], [132, 6], [156, 6]]],
  9: [292, [[60, 2], [110, 5], [160, 8], [192, 8]]],
  10: [346, [[72, 4], [130, 5], [192, 8], [224, 8]]]
};
// 표 1: 나머지 비트 수
const REMAINDER = { 1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 0, 8: 0, 9: 0, 10: 0 };
// 표 7: 바이트 모드 최대 글자(바이트) 수 [L, M, Q, H]
const BYTE_CAPACITY = {
  1: [17, 14, 11, 7], 2: [32, 26, 20, 14], 3: [53, 42, 32, 24], 4: [78, 62, 46, 34], 5: [106, 84, 60, 44],
  6: [134, 106, 74, 58], 7: [154, 122, 86, 64], 8: [192, 152, 108, 84], 9: [230, 180, 130, 98], 10: [271, 213, 151, 119]
};
// 부록 E 표 E.1: 정렬 패턴 중심 좌표
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
// 부록 C 표 C.1: 마스크를 씌운 형식 정보 (비트 14부터 0까지)
const FORMAT = {
  L: ['111011111000100', '111001011110011', '111110110101010', '111100010011101', '110011000101111', '110001100011000', '110110001000001', '110100101110110'],
  M: ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000'],
  Q: ['011010101011111', '011000001101000', '011111100110001', '011101000000110', '010010010110100', '010000110000011', '010111011011010', '010101111101101'],
  H: ['001011010001001', '001001110111110', '001110011100111', '001100111010000', '000011101100010', '000001001010101', '000110100001100', '000100000111011']
};
// 부록 D 표 D.1: 버전 정보 (비트 17부터 0까지)
const VERSION_INFO = { 7: '000111110010010100', 8: '001000010110111100', 9: '001001101010011001', 10: '001010010011010011' };
const LEVEL_ORDER = ['L', 'M', 'Q', 'H'];

// ---------- 따로 쓴 해독기 ----------
// GF(256) 곱셈: 표 없이 자리올림 없는 곱셈 뒤 0x11D로 줄인다.
function gmul(a, b) {
  let p = 0;
  while (b) { if (b & 1) p ^= a; a <<= 1; if (a & 0x100) a ^= 0x11D; b >>= 1; }
  return p;
}
function syndromes(codeword, count) {
  const out = [];
  let alpha = 1;
  for (let i = 0; i < count; i++) {
    let s = 0;
    for (const c of codeword) s = gmul(s, alpha) ^ c;
    out.push(s);
    alpha = gmul(alpha, 2);
  }
  return out;
}
function bitLength(n) { return n === 0 ? 0 : 32 - Math.clz32(n); }
function polyRemainder(value, gen) {
  while (bitLength(value) >= bitLength(gen)) value ^= gen << (bitLength(value) - bitLength(gen));
  return value;
}
const MASK_RULE = [
  (i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0
];
function formatCells(size) {
  const one = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const two = [];
  for (let r = size - 1; r >= size - 7; r--) two.push([r, 8]);
  for (let c = size - 8; c <= size - 1; c++) two.push([8, c]);
  return [one, two];
}
function isFunction(r, c, version) {
  const size = version * 4 + 17, centers = ALIGN[version];
  if (r < 9 && c < 9) return true;
  if (r < 9 && c >= size - 8) return true;
  if (r >= size - 8 && c < 9) return true;
  if (r === 6 || c === 6) return true;
  if (version >= 7 && ((r < 6 && c >= size - 11 && c < size - 8) || (c < 6 && r >= size - 11 && r < size - 8))) return true;
  for (const ar of centers) for (const ac of centers) {
    const corner = (ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6);
    if (!corner && Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2) return true;
  }
  return false;
}
// 데이터 칸을 읽는 순서: 오른쪽 아래에서 두 열씩, 위로 한 번 아래로 한 번
function zigzagCells(version) {
  const size = version * 4 + 17, cells = [];
  let pair = 0;
  for (let x = size - 1; x > 0; x -= 2, pair++) {
    if (x === 6) x = 5;
    const rows = [...Array(size).keys()];
    if (pair % 2 === 0) rows.reverse();
    for (const r of rows) for (const c of [x, x - 1]) if (!isFunction(r, c, version)) cells.push([r, c]);
  }
  return cells;
}
function readZigzag(m, version) { return zigzagCells(version).map(([r, c]) => (m[r][c] ? 1 : 0)); }

// 고정 패턴을 표준 모양과 대조한다. 틀리면 throw.
function checkFixed(m, version) {
  const size = m.length;
  const finder = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
      if (m[r0 + r][c0 + c] !== (finder[r][c] === '1')) throw new Error('finder at ' + r0 + ',' + c0);
    }
  }
  for (let i = 0; i < 8; i++) {
    const light = [[7, i], [i, 7], [7, size - 1 - i], [i, size - 8], [size - 8, i], [size - 1 - i, 7]];
    for (const [r, c] of light) if (m[r][c]) throw new Error('separator ' + r + ',' + c);
  }
  for (let i = 8; i <= size - 9; i++) {
    if (m[6][i] !== (i % 2 === 0) || m[i][6] !== (i % 2 === 0)) throw new Error('timing ' + i);
  }
  const ring = ['11111', '10001', '10101', '10001', '11111'];
  for (const ar of ALIGN[version]) for (const ac of ALIGN[version]) {
    if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      if (m[ar - 2 + r][ac - 2 + c] !== (ring[r][c] === '1')) throw new Error('alignment ' + ar + ',' + ac);
    }
  }
  if (!m[4 * version + 9][8]) throw new Error('dark module');
}

// QR 행렬을 끝까지 읽어 글자와 정보를 돌려준다. 이상한 곳이 있으면 throw.
function decode(m) {
  const size = m.length;
  if (m.some((row) => row.length !== size)) throw new Error('not square');
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 10) throw new Error('size ' + size);
  checkFixed(m, version);

  const [one, two] = formatCells(size).map((cells) => cells.map(([r, c]) => (m[r][c] ? '1' : '0')).join(''));
  if (one !== two) throw new Error('format copies differ');
  const raw = parseInt(one, 2);
  if (polyRemainder(raw ^ 0x5412, 0x537) !== 0) throw new Error('format BCH');
  const level = LEVEL_ORDER[[1, 0, 3, 2].indexOf((raw ^ 0x5412) >> 13)];
  const mask = ((raw ^ 0x5412) >> 10) & 7;
  if (FORMAT[level][mask] !== one) throw new Error('format not in table C.1');

  if (version >= 7) {
    let a = '', b = '';
    for (let bit = 17; bit >= 0; bit--) {
      const row = Math.floor(bit / 3), col = size - 11 + (bit % 3);
      a += m[row][col] ? '1' : '0';
      b += m[col][row] ? '1' : '0';
    }
    if (a !== b) throw new Error('version copies differ');
    if (polyRemainder(parseInt(a, 2), 0x1F25) !== 0) throw new Error('version BCH');
    if (parseInt(a, 2) >> 12 !== version || VERSION_INFO[version] !== a) throw new Error('version info');
  }

  const plain = m.map((row, i) => row.map((v, j) => (isFunction(i, j, version) ? v : v !== MASK_RULE[mask](i, j))));
  const bits = readZigzag(plain, version);
  const [total, perLevel] = TABLE9[version];
  const [ecTotal, blocks] = perLevel[LEVEL_ORDER.indexOf(level)];
  if (bits.length !== total * 8 + REMAINDER[version]) throw new Error('module count ' + bits.length);
  const words = [];
  for (let i = 0; i < total * 8; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));

  // 블록 나누기: 짧은 블록이 앞, 긴 블록(데이터 1개 더)이 뒤
  const ecPer = ecTotal / blocks, dataTotal = total - ecTotal;
  const shortLen = Math.floor(dataTotal / blocks), longCount = dataTotal % blocks;
  const lens = Array.from({ length: blocks }, (_, b) => shortLen + (b >= blocks - longCount ? 1 : 0));
  const data = lens.map(() => []), ec = lens.map(() => []);
  let k = 0;
  for (let i = 0; i <= shortLen; i++) for (let b = 0; b < blocks; b++) if (i < lens[b]) data[b].push(words[k++]);
  for (let i = 0; i < ecPer; i++) for (let b = 0; b < blocks; b++) ec[b].push(words[k++]);
  if (k !== total) throw new Error('codeword count');
  data.forEach((d, b) => {
    if (syndromes(d.concat(ec[b]), ecPer).some((s) => s !== 0)) throw new Error('Reed-Solomon syndrome in block ' + b);
  });

  const stream = data.flat().flatMap((w) => [7, 6, 5, 4, 3, 2, 1, 0].map((s) => (w >> s) & 1));
  let p = 0;
  const take = (n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 2 + stream[p++]; return v; };
  if (take(4) !== 4) throw new Error('not byte mode');
  const length = take(version <= 9 ? 8 : 16);
  if (p + length * 8 > stream.length) throw new Error('length too big');
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) bytes[i] = take(8);
  const term = Math.min(4, stream.length - p);
  if (take(term) !== 0) throw new Error('terminator');
  while (p % 8) if (take(1) !== 0) throw new Error('bit padding');
  for (let pad = 0; p < stream.length; pad++) if (take(8) !== (pad % 2 ? 0x11 : 0xEC)) throw new Error('pad bytes');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return { text, version, level, mask, bytes: length, plain };
}

// 벌점(표준 7.8.3)을 해독기 쪽에서 따로 센다.
function score(m) {
  const n = m.length;
  let total = 0, dark = 0;
  const lines = [];
  for (let i = 0; i < n; i++) { lines.push(m[i]); lines.push(m.map((row) => row[i])); }
  const at = (line, i) => (i >= 0 && i < n ? line[i] : false);
  const A = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], B = A.slice().reverse();
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) run++;
      else { if (run >= 5) total += 3 + run - 5; run = 1; }
    }
    for (let s = -10; s < n + 10; s++) {
      for (const pat of [A, B]) if (pat.every((v, t) => at(line, s + t) === (v === 1))) total += 40;
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (m[i][j]) dark++;
    if (i + 1 < n && j + 1 < n) {
      const v = m[i][j];
      if (m[i][j + 1] === v && m[i + 1][j] === v && m[i + 1][j + 1] === v) total += 3;
    }
  }
  return total + 10 * Math.floor(Math.abs(200 * dark - 100 * n * n) / (10 * n * n));
}
// 풀어 놓은 행렬에 마스크 하나와 그 형식 정보를 씌운다.
function remask(plain, version, level, mask) {
  const size = plain.length;
  const out = plain.map((row, i) => row.map((v, j) => (isFunction(i, j, version) ? v : v !== MASK_RULE[mask](i, j))));
  for (const cells of formatCells(size)) cells.forEach(([r, c], t) => { out[r][c] = FORMAT[level][mask][t] === '1'; });
  return out;
}

// ---------- 시험 글자 ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const PIECES = ['a', 'Z', '7', '/', '#', '&', ' ', '=', '?', '%', 'é', 'ß', '골', '목', '점', '등', '켜', '요', '·', '😀', '🌙', '\n', '"', '<'];
function textOfBytes(rand, minBytes, maxBytes) {
  const target = minBytes + Math.floor(rand() * (maxBytes - minBytes + 1));
  let s = '';
  while (Buffer.byteLength(s) < target) {
    const piece = PIECES[Math.floor(rand() * PIECES.length)];
    if (Buffer.byteLength(s + piece) <= maxBytes) s += piece;
    else if (Buffer.byteLength(s + 'a') <= maxBytes) s += 'a';
    else break;
  }
  return s;
}
function flip(m, r, c) { const copy = m.map((row) => row.slice()); copy[r][c] = !copy[r][c]; return copy; }

// ---------- 검사 ----------
test('해독기의 리드-솔로몬 규칙이 표준 예시(1-M, HELLO WORLD)와 맞는다', () => {
  const word = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17, 196, 35, 39, 119, 235, 215, 231, 226, 93, 23];
  assert.deepEqual(syndromes(word, 10), new Array(10).fill(0));
  word[3] ^= 1;
  assert.ok(syndromes(word, 10).some((s) => s !== 0));
});

test('표준 표끼리 맞는다: 형식·버전 정보 BCH, 표 7과 표 9', () => {
  LEVEL_ORDER.forEach((level, li) => FORMAT[level].forEach((s, mask) => {
    const raw = parseInt(s, 2) ^ 0x5412;
    assert.equal(polyRemainder(raw, 0x537), 0);
    assert.equal(raw >> 10, ([1, 0, 3, 2][li] << 3) | mask);
  }));
  for (const v of [7, 8, 9, 10]) assert.equal(polyRemainder(parseInt(VERSION_INFO[v], 2), 0x1F25), 0);
  for (let v = 1; v <= 10; v++) {
    LEVEL_ORDER.forEach((_, li) => {
      const data = TABLE9[v][0] - TABLE9[v][1][li][0];
      assert.equal(BYTE_CAPACITY[v][li], Math.floor((data * 8 - 4 - (v <= 9 ? 8 : 16)) / 8));
    });
  }
});

test('무작위 글자 480개가 모든 버전과 수준에서 그대로 돌아온다', () => {
  const rand = rng(20261216);
  const seen = new Set();
  let n = 0;
  for (let v = 1; v <= 10; v++) {
    LEVEL_ORDER.forEach((level, li) => {
      const lo = v === 1 ? 0 : BYTE_CAPACITY[v - 1][li] + 1, hi = BYTE_CAPACITY[v][li];
      for (let t = 0; t < 12; t++) {
        const text = textOfBytes(rand, lo, hi);
        const got = decode(qr.matrix(text, level));
        assert.equal(got.text, text);
        assert.equal(got.level, level);
        assert.equal(got.version, v, 'smallest version for ' + Buffer.byteLength(text) + ' bytes at ' + level);
        seen.add(v + level + got.mask);
        n++;
      }
    });
  }
  assert.equal(n, 480);
  assert.ok(seen.size > 100, 'masks vary: ' + seen.size);
});

test('골목 주소와 경계 글자', () => {
  const urls = ['https://example.github.io/night-alley/#r=K7M2QX&at=r1', 'https://example.github.io/night-alley/#r=23456Z&at=r2',
    'https://example.github.io/night-alley/#r=ABCDEF&at=sns', 'https://example.github.io/night-alley/'];
  for (const url of urls) for (const level of LEVEL_ORDER) assert.equal(decode(qr.matrix(url, level)).text, url);
  assert.equal(decode(qr.matrix(urls[0])).level, 'M', 'default level is M');
  assert.equal(decode(qr.matrix(urls[0])).version, 4);
  assert.equal(decode(qr.matrix('')).text, '');
  assert.equal(decode(qr.matrix('')).version, 1);
  LEVEL_ORDER.forEach((level, li) => {
    for (let v = 1; v <= 10; v++) {
      const cap = BYTE_CAPACITY[v][li];
      assert.equal(decode(qr.matrix('x'.repeat(cap), level)).version, v);
      if (v < 10) assert.equal(decode(qr.matrix('x'.repeat(cap + 1), level)).version, v + 1);
    }
    assert.throws(() => qr.matrix('x'.repeat(BYTE_CAPACITY[10][li] + 1), level), (e) => e instanceof RangeError && /at most/.test(e.message));
  });
  assert.throws(() => qr.matrix('골'.repeat(72), 'M'), RangeError, '216 bytes of Korean do not fit M');
  assert.equal(decode(qr.matrix('골'.repeat(71), 'M')).text, '골'.repeat(71));
  assert.throws(() => qr.matrix('a', 'X'), RangeError);
});

test('고정 패턴과 정렬 패턴 자리가 표준 값과 같다', () => {
  for (let v = 1; v <= 10; v++) {
    const text = 'x'.repeat(BYTE_CAPACITY[v][0]);
    const m = qr.matrix(text, 'L');
    assert.equal(m.length, 17 + 4 * v);
    assert.doesNotThrow(() => checkFixed(m, v));
    const count = m.length * m.length - [...Array(m.length).keys()].reduce((s, i) => s + m.filter((_, j) => isFunction(i, j, v)).length, 0);
    assert.equal(count, TABLE9[v][0] * 8 + REMAINDER[v], 'data modules of version ' + v);
  }
});

test('고른 마스크가 벌점 8개 중 가장 낮다', () => {
  const rand = rng(7);
  // 한쪽으로 치우친 글자(0x00, 0x7F만)는 마스크마다 검은 칸 비율이 크게 달라 벌점 4도 시험한다
  for (let t = 0; t < 280; t++) {
    const level = LEVEL_ORDER[t % 4];
    const cap = BYTE_CAPACITY[1 + (t % 10)][LEVEL_ORDER.indexOf(level)];
    const text = t >= 240 ? (t % 2 ? '\u007f' : '\u0000').repeat(cap - (t % 3)) : textOfBytes(rand, 0, cap);
    checkMask(text, level);
  }
  // 1,500개 중 검은 칸 비율(벌점 4)이 마스크를 바꾼 두 경우
  checkMask('골점요켜·점=ß</7', 'M');
  checkMask('&é😀골"aaa', 'H');
});
function checkMask(text, level) {
  const got = decode(qr.matrix(text, level));
  const scores = [...Array(8).keys()].map((mask) => score(remask(got.plain, got.version, level, mask)));
  assert.equal(got.mask, scores.indexOf(Math.min(...scores)), 'scores ' + scores.join(','));
}

test('칸 하나만 뒤집어도 해독기가 알아챈다', () => {
  const rand = rng(99);
  let caught = 0, tries = 0;
  for (let v = 1; v <= 10; v++) {
    for (const level of LEVEL_ORDER) {
      const li = LEVEL_ORDER.indexOf(level);
      const m = qr.matrix(textOfBytes(rand, v === 1 ? 1 : BYTE_CAPACITY[v - 1][li] + 1, BYTE_CAPACITY[v][li]), level);
      const size = m.length;
      assert.equal(size, 17 + 4 * v);
      // 나머지 비트 칸은 코드어에 들지 않으니 뺀다
      const cells = zigzagCells(v).slice(0, TABLE9[v][0] * 8);
      for (let t = 0; t < 6; t++) {
        const [r, c] = cells[Math.floor(rand() * cells.length)];
        tries++;
        assert.throws(() => decode(flip(m, r, c)), /syndrome/);
        caught++;
      }
      // 두 칸, 세 칸을 함께 뒤집어도 알아챈다
      for (let t = 0; t < 2; t++) {
        let bad = m;
        const picked = new Set();
        while (picked.size < 2 + t) picked.add(Math.floor(rand() * cells.length));
        for (const i of picked) bad = flip(bad, cells[i][0], cells[i][1]);
        tries++;
        assert.throws(() => decode(bad), /syndrome/);
        caught++;
      }
      assert.throws(() => decode(flip(m, 8, 2)), /format/);
      assert.throws(() => decode(flip(m, size - 3, 8)), /format/);
      assert.throws(() => decode(flip(m, 3, 3)), /finder/);
      assert.throws(() => decode(flip(m, 6, 9)), /timing/);
      if (v >= 7) assert.throws(() => decode(flip(m, 2, size - 10)), /version/);
    }
  }
  assert.equal(caught, tries);
  assert.ok(caught >= 200, 'flips: ' + caught);
});

test('SVG: path 하나, role img, 이름표, 칸과 같은 모양', () => {
  const url = 'https://example.github.io/night-alley/#r=K7M2QX&at=r1';
  const s = qr.svg(url, { label: '우리 가게 QR "골목" <A&B>' });
  const m = qr.matrix(url);
  assert.equal((s.match(/<path/g) || []).length, 1);
  assert.match(s, /role="img"/);
  assert.match(s, /aria-label="우리 가게 QR &quot;골목&quot; &lt;A&amp;B&gt;"/);
  assert.match(s, /shape-rendering="crispEdges"/);
  assert.match(s, new RegExp('viewBox="0 0 ' + (m.length + 8) + ' ' + (m.length + 8) + '"'));
  assert.match(s, /fill="#1D1D1F"/);
  assert.match(s, /fill="#FFFFFF"/);
  // path를 다시 칸으로 풀어 행렬과 대조한다
  const d = s.match(/ d="([^"]*)"/)[1];
  const back = m.map((row) => row.map(() => false));
  for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < +w; i++) back[+y - 4][+x - 4 + i] = true;
  }
  assert.deepEqual(back, m);
  const plain = qr.svg('a', { level: 'H', margin: 2, dark: '#000', light: '#eee' });
  assert.match(plain, /viewBox="0 0 25 25"/);
  assert.match(plain, /fill="#000"/);
  assert.doesNotMatch(plain, /aria-label/);
});

test('버전 10 하나를 만드는 데 오래 걸리지 않는다', () => {
  const start = process.hrtime.bigint();
  qr.matrix('x'.repeat(213), 'M');
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  assert.ok(ms < 300, ms + ' ms');
});
