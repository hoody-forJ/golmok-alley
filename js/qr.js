// QR 코드 만들기. ISO/IEC 18004를 따라 바이트 모드(UTF-8), 버전 1~10, 오류 정정 L·M·Q·H를 만든다.
// 외부 라이브러리 없이 동작한다. 결과는 true(검은 칸)와 false(흰 칸)의 2차원 배열이다.
(function (A) {
  // 오류 정정 수준별 형식 정보 비트와 표 안의 순서
  var LEVELS = { L: { bits: 1, i: 0 }, M: { bits: 0, i: 1 }, Q: { bits: 3, i: 2 }, H: { bits: 2, i: 3 } };

  // 표준 표 9: 버전마다 [L, M, Q, H] 각각 [블록당 정정 코드어 수, 묶음1 블록 수, 묶음1 데이터 수, 묶음2 블록 수, 묶음2 데이터 수]
  var BLOCKS = [null,
    [[7, 1, 19, 0, 0], [10, 1, 16, 0, 0], [13, 1, 13, 0, 0], [17, 1, 9, 0, 0]],
    [[10, 1, 34, 0, 0], [16, 1, 28, 0, 0], [22, 1, 22, 0, 0], [28, 1, 16, 0, 0]],
    [[15, 1, 55, 0, 0], [26, 1, 44, 0, 0], [18, 2, 17, 0, 0], [22, 2, 13, 0, 0]],
    [[20, 1, 80, 0, 0], [18, 2, 32, 0, 0], [26, 2, 24, 0, 0], [16, 4, 9, 0, 0]],
    [[26, 1, 108, 0, 0], [24, 2, 43, 0, 0], [18, 2, 15, 2, 16], [22, 2, 11, 2, 12]],
    [[18, 2, 68, 0, 0], [16, 4, 27, 0, 0], [24, 4, 19, 0, 0], [28, 4, 15, 0, 0]],
    [[20, 2, 78, 0, 0], [18, 4, 31, 0, 0], [18, 2, 14, 4, 15], [26, 4, 13, 1, 14]],
    [[24, 2, 97, 0, 0], [22, 2, 38, 2, 39], [22, 4, 18, 2, 19], [26, 4, 14, 2, 15]],
    [[30, 2, 116, 0, 0], [22, 3, 36, 2, 37], [20, 4, 16, 4, 17], [24, 4, 12, 4, 13]],
    [[18, 2, 68, 2, 69], [26, 4, 43, 1, 44], [24, 6, 19, 2, 20], [28, 6, 15, 2, 16]]
  ];
  var MAX_VERSION = 10;

  // 표준 8.8의 마스크 8가지. r은 행, c는 열이다.
  var MASKS = [
    function (r, c) { return (r + c) % 2 === 0; },
    function (r) { return r % 2 === 0; },
    function (r, c) { return c % 3 === 0; },
    function (r, c) { return (r + c) % 3 === 0; },
    function (r, c) { return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; },
    function (r, c) { return (r * c) % 2 + (r * c) % 3 === 0; },
    function (r, c) { return ((r * c) % 2 + (r * c) % 3) % 2 === 0; },
    function (r, c) { return ((r + c) % 2 + (r * c) % 3) % 2 === 0; }
  ];

  // GF(256) 지수표와 로그표. 원시 다항식은 x^8+x^4+x^3+x^2+1(0x11D)이다.
  var EXP = new Array(512), LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();
  function mul(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }

  // 리드-솔로몬 정정 코드어를 만든다. 생성 다항식의 근은 α^0 … α^(n-1)이다.
  function reedSolomon(data, n) {
    var gen = [1];
    for (var i = 0; i < n; i++) {
      var next = new Array(gen.length + 1).fill(0);
      for (var j = 0; j < gen.length; j++) { next[j] ^= gen[j]; next[j + 1] ^= mul(gen[j], EXP[i]); }
      gen = next;
    }
    var rest = new Array(n).fill(0);
    data.forEach(function (byte) {
      var factor = byte ^ rest.shift();
      rest.push(0);
      for (var k = 0; k < n; k++) rest[k] ^= mul(gen[k + 1], factor);
    });
    return rest;
  }

  // 다항식 나눗셈의 나머지로 BCH 검사 비트를 붙인다(형식 정보와 버전 정보).
  function bch(value, poly, polyBits) {
    var r = value << (polyBits - 1);
    for (var b = 31; b >= polyBits - 1; b--) if ((r >>> b) & 1) r ^= poly << (b - polyBits + 1);
    return (value << (polyBits - 1)) | r;
  }

  function dataCodewords(spec) { return spec[1] * spec[2] + spec[3] * spec[4]; }
  function countBits(version) { return version < 10 ? 8 : 16; }

  // 정렬 패턴 중심 좌표. 버전 1은 없다.
  function alignment(version) {
    if (version === 1) return [];
    var n = Math.floor(version / 7) + 2, size = version * 4 + 17;
    var step = Math.ceil((version * 4 + 4) / (n * 2 - 2)) * 2, list = [];
    for (var p = size - 7; list.length < n - 1; p -= step) list.unshift(p);
    return [6].concat(list);
  }

  // 데이터 비트열을 만든다: 모드 0100, 길이, 바이트, 종료 0000, 채움 바이트 0xEC 0x11
  function encodeData(bytes, version, capacity) {
    var bits = [];
    function put(value, length) { for (var i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); }
    put(4, 4);
    put(bytes.length, countBits(version));
    bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, capacity * 8 - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < capacity * 8; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var out = [];
    for (var i = 0; i < bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    return out;
  }

  // 블록으로 나누고 정정 코드어를 붙여 표준 순서대로 섞는다.
  function interleave(data, spec) {
    var blocks = [], pos = 0;
    for (var g = 0; g < 2; g++) {
      for (var b = 0; b < spec[1 + g * 2]; b++) {
        var part = data.slice(pos, pos + spec[2 + g * 2]);
        pos += part.length;
        blocks.push({ data: part, ec: reedSolomon(part, spec[0]) });
      }
    }
    var out = [], longest = Math.max(spec[2], spec[4]);
    for (var i = 0; i < longest; i++) blocks.forEach(function (bl) { if (i < bl.data.length) out.push(bl.data[i]); });
    for (var j = 0; j < spec[0]; j++) blocks.forEach(function (bl) { out.push(bl.ec[j]); });
    return out;
  }

  // 고정 패턴(파인더, 분리대, 타이밍, 정렬, 검은 칸)을 그리고 형식·버전 자리를 예약한다.
  function base(version) {
    var size = version * 4 + 17;
    var grid = [], fixed = [];
    for (var r = 0; r < size; r++) { grid.push(new Array(size).fill(false)); fixed.push(new Array(size).fill(false)); }
    function set(row, col, dark) { grid[row][col] = dark; fixed[row][col] = true; }
    [[0, 0], [0, size - 7], [size - 7, 0]].forEach(function (p) {
      for (var dr = -1; dr <= 7; dr++) for (var dc = -1; dc <= 7; dc++) {
        var row = p[0] + dr, col = p[1] + dc;
        if (row < 0 || col < 0 || row >= size || col >= size) continue;
        var ring = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        set(row, col, ring !== 2 && ring !== 4);
      }
    });
    for (var i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    var centers = alignment(version), last = size - 7;
    centers.forEach(function (cr) {
      centers.forEach(function (cc) {
        // 파인더와 겹치는 세 모서리는 건너뛴다
        if ((cr === 6 && (cc === 6 || cc === last)) || (cr === last && cc === 6)) return;
        for (var dr = -2; dr <= 2; dr++) for (var dc = -2; dc <= 2; dc++) {
          set(cr + dr, cc + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      });
    });
    for (var k = 0; k < 9; k++) { fixed[8][k] = fixed[k][8] = true; }
    for (var m = 0; m < 8; m++) { fixed[8][size - 1 - m] = fixed[size - 1 - m][8] = true; }
    set(size - 8, 8, true);
    if (version >= 7) {
      var info = bch(version, 0x1F25, 13);
      for (var b = 0; b < 18; b++) {
        var dark = ((info >>> b) & 1) === 1, a = size - 11 + b % 3, c = Math.floor(b / 3);
        set(c, a, dark);
        set(a, c, dark);
      }
    }
    return { size: size, grid: grid, fixed: fixed };
  }

  // 코드어를 오른쪽 아래부터 두 열씩 지그재그로 채운다. 6번 열(타이밍)은 건너뛴다.
  function place(sym, codewords) {
    var size = sym.size, bit = 0, total = codewords.length * 8, upward = true;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var step = 0; step < size; step++) {
        var row = upward ? size - 1 - step : step;
        for (var d = 0; d < 2; d++) {
          var col = right - d;
          if (sym.fixed[row][col]) continue;
          sym.grid[row][col] = bit < total && ((codewords[bit >>> 3] >>> (7 - (bit & 7))) & 1) === 1;
          bit++;
        }
      }
      upward = !upward;
    }
  }

  // 형식 정보 15비트를 두 군데에 쓴다.
  function drawFormat(grid, levelBits, mask) {
    var size = grid.length, info = bch((levelBits << 3) | mask, 0x537, 11) ^ 0x5412;
    for (var i = 0; i < 15; i++) {
      var dark = ((info >>> i) & 1) === 1;
      if (i < 6) grid[i][8] = dark;
      else if (i < 8) grid[i + 1][8] = dark;
      else if (i === 8) grid[8][7] = dark;
      else grid[8][14 - i] = dark;
      if (i < 8) grid[8][size - 1 - i] = dark;
      else grid[size - 15 + i][8] = dark;
    }
  }

  // 표준 7.8.3의 벌점 네 가지를 더한다.
  function penalty(grid) {
    var size = grid.length, score = 0, dark = 0;
    var lines = [];
    for (var i = 0; i < size; i++) {
      lines.push(grid[i]);
      lines.push(grid.map(function (row) { return row[i]; }));
    }
    lines.forEach(function (line) {
      for (var s = 0; s < size;) {
        var e = s;
        while (e < size && line[e] === line[s]) e++;
        if (e - s >= 5) score += e - s - 2;
        s = e;
      }
      var padded = [false, false, false, false].concat(line, [false, false, false, false]);
      var text = padded.map(function (v) { return v ? '1' : '0'; }).join('');
      for (var p = text.indexOf('1011101'); p !== -1; p = text.indexOf('1011101', p + 1)) {
        if (text.slice(p - 4, p) === '0000') score += 40;
        if (text.slice(p + 7, p + 11) === '0000') score += 40;
      }
    });
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        if (grid[r][c]) dark++;
        if (r < size - 1 && c < size - 1 && grid[r][c] === grid[r][c + 1] &&
            grid[r][c] === grid[r + 1][c] && grid[r][c] === grid[r + 1][c + 1]) score += 3;
      }
    }
    return score + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  }

  // 글자를 넣을 수 있는 가장 작은 버전을 고르고, 벌점이 가장 낮은 마스크로 그린다.
  function matrix(text, level) {
    var lv = LEVELS[level === undefined ? 'M' : level];
    if (!lv) throw new RangeError('qr: level must be L, M, Q or H');
    var bytes = Array.from(new TextEncoder().encode(String(text)));
    var version = 1;
    while (version <= MAX_VERSION &&
      4 + countBits(version) + bytes.length * 8 > dataCodewords(BLOCKS[version][lv.i]) * 8) version++;
    if (version > MAX_VERSION) {
      var most = Math.floor((dataCodewords(BLOCKS[MAX_VERSION][lv.i]) * 8 - 20) / 8);
      throw new RangeError('qr: text is ' + bytes.length + ' bytes, level ' + (level || 'M') + ' holds at most ' + most);
    }
    var spec = BLOCKS[version][lv.i];
    var sym = base(version);
    place(sym, interleave(encodeData(bytes, version, dataCodewords(spec)), spec));
    var best = null;
    for (var mask = 0; mask < 8; mask++) {
      var grid = sym.grid.map(function (row, r) {
        return row.map(function (v, c) { return sym.fixed[r][c] ? v : v !== MASKS[mask](r, c); });
      });
      drawFormat(grid, lv.bits, mask);
      var score = penalty(grid);
      if (!best || score < best.score) best = { grid: grid, score: score };
    }
    return best.grid;
  }

  function escapeXml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  // SVG 문자열을 만든다. 검은 칸은 가로로 이어 붙여 path 하나로 그린다.
  function svg(text, opts) {
    var o = opts || {};
    var grid = matrix(text, o.level === undefined ? 'M' : o.level);
    var margin = Number.isFinite(o.margin) ? Math.max(0, Math.floor(o.margin)) : 4;
    var dark = o.dark || '#1D1D1F', light = o.light || '#FFFFFF';
    var full = grid.length + margin * 2, d = '';
    grid.forEach(function (row, r) {
      for (var c = 0; c < row.length;) {
        if (!row[c]) { c++; continue; }
        var e = c;
        while (e < row.length && row[e]) e++;
        d += 'M' + (c + margin) + ' ' + (r + margin) + 'h' + (e - c) + 'v1h-' + (e - c) + 'z';
        c = e;
      }
    });
    var label = o.label === undefined ? '' : ' aria-label="' + escapeXml(o.label) + '"';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + full + ' ' + full + '" role="img"' + label +
      ' shape-rendering="crispEdges"><rect width="' + full + '" height="' + full + '" fill="' + escapeXml(light) + '"/>' +
      '<path fill="' + escapeXml(dark) + '" d="' + d + '"/></svg>';
  }

  A.qr = { matrix: matrix, svg: svg };
  if (typeof module !== 'undefined') module.exports = A.qr;
})(globalThis.Alley = globalThis.Alley || {});
