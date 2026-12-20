// fx: a small moving picture for every shop (FACTS_ADD A17).
// Eight shops of the first view have their own picture, drawn from their own search words; every other
// shop gets the picture of its kind. One hand: 2 px rounded ink lines on a 48 grid over flat fills
// from one small palette (css/fx.css, --fx-*).
// The picture also tells the state of the shop: off (calm, nothing moves), warm (reservations from half of
// the shop's own number: one slow motion), on (the 20:30 result says it opens: fire, steam, glow).
// Only transform and opacity move (css/fx.css). Words for screen readers live in A.copy.fx.
(function (A) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const KINDS = ['food', 'cafe', 'dessert', 'goods'];
  const STATES = ['off', 'warm', 'on'];
  // The shops with their own picture, and the kind each picture belongs to. The owner may change the kind
  // of the own shop on the conditions screen: then the picture of the new kind is used
  const SHOPS = Object.freeze({
    A: Object.freeze({ kind: 'cafe', draw: 'latte' }),
    B: Object.freeze({ kind: 'dessert', draw: 'slice' }),
    C: Object.freeze({ kind: 'goods', draw: 'gift' }),
    D: Object.freeze({ kind: 'cafe', draw: 'moka' }),
    E: Object.freeze({ kind: 'dessert', draw: 'macaron' }),
    F: Object.freeze({ kind: 'food', draw: 'grill' }),
    G: Object.freeze({ kind: 'goods', draw: 'teddy' }),
    H: Object.freeze({ kind: 'cafe', draw: 'drip' })
  });

  // ---------- pure logic (tested in tests/fx.test.js) ----------
  // Before the result: warm (a small living fire) from half of the number the shop asks for, else off.
  // After the result: on when the result opens the shop, off when it does not.
  function stateOf(n, m, result, id) {
    if (result && Array.isArray(result.open)) return result.open.map(String).indexOf(String(id)) >= 0 ? 'on' : 'off';
    const need = Math.max(1, m | 0);
    return (n | 0) * 2 >= need ? 'warm' : 'off';
  }
  // Share of the bar the ember sits on: 0..1
  const shareOf = (n, m) => (m > 0 ? Math.max(0, Math.min(1, n / m)) : 0);
  // Staggered start of the ignite moment: 60 ms apart
  const igniteDelay = (i) => Math.max(0, i | 0) * 60;
  // The ember at the tip of a meter: 'full' at the number, 'hot' one reservation short, else 'low'
  function heatOf(n, m) {
    const need = Math.max(1, m | 0);
    const k = n | 0;
    if (k >= need) return 'full';
    return need > 1 && k === need - 1 ? 'hot' : 'low';
  }
  // The meter tip bursts once only when a count reaches the number (not on the first paint)
  const reached = (before, now, m) => typeof before === 'number' && before < Math.max(1, m | 0) && (now | 0) >= Math.max(1, m | 0);
  // Which drawing a shop gets: its own when the id is known and the kind still fits, else the kind's
  function subjectOf(kind, id) {
    const k = KINDS.indexOf(kind) >= 0 ? kind : 'cafe';
    const key = id == null ? '' : String(id);
    const own = Object.prototype.hasOwnProperty.call(SHOPS, key) ? SHOPS[key] : null;
    return own && own.kind === k ? { kind: k, draw: own.draw, shop: key } : { kind: k, draw: k, shop: null };
  }

  // ---------- drawing ----------
  // Every moving part gets its own period (1.1 to 2.4 s) and phase, so that nothing moves in step
  const P = {
    flame: [[1.3, -0.2], [1.7, -0.9], [1.1, -0.5], [1.5, -1.2]],
    steam: [[2.1, 0], [1.8, -0.7], [2.3, -1.4]],
    spark: [[1.6, -0.3], [2.2, -1.1]],
    ember: [[1.9, 0], [1.4, -0.6], [2.0, -1.2]],
    glow: [[2.2, -0.4]],
    drop: [[1.8, -0.2]],
    sway: [[2.4, -0.6]],
    bob: [[2.0, -0.3]]
  };
  function el(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach((k) => n.setAttribute(k, attrs[k]));
    return n;
  }
  function timed(n, kind, i) {
    const t = P[kind][i % P[kind].length];
    n.setAttribute('style', '--fx-d:' + t[0] + 's;--fx-p:' + t[1] + 's');
    return n;
  }
  const moving = (cls, d, kind, i) => timed(el('path', { class: cls, d }), kind, i);
  // ink: a line only; solid: a flat fill with the ink line around it; flat: a fill without a line
  const ink = (d, cls) => el('path', { class: 'fx-ink' + (cls ? ' ' + cls : ''), d });
  const solid = (c, d, cls) => el('path', { class: 'fx-ink c-' + c + (cls ? ' ' + cls : ''), d });
  const flat = (c, d, cls) => el('path', { class: 'fx-flat c-' + c + (cls ? ' ' + cls : ''), d });
  const group = (cls, kids, kind, i) => { const g = el('g', { class: cls }); g.append(...kids); return kind ? timed(g, kind, i) : g; };
  const glow = (cx, cy, r) => timed(el('circle', { class: 'fx-glow', cx, cy, r }), 'glow', 0);
  const r1 = (v) => Math.round(v * 100) / 100;
  // A flame tongue with its base at (x, y) and height h
  // The tip leans a little to the right and comes to a point, so it reads as fire, not as a drop
  function tongue(x, y, h) {
    const w = h * 0.34;
    const tx = r1(x + w * 0.22);
    const ty = r1(y - h);
    return 'M' + x + ' ' + y +
      'C' + r1(x - w * 1.15) + ' ' + r1(y - h * 0.3) + ' ' + r1(x - w * 0.75) + ' ' + r1(y - h * 0.7) + ' ' + tx + ' ' + ty +
      'C' + r1(x + w * 0.75) + ' ' + r1(y - h * 0.62) + ' ' + r1(x + w * 1.15) + ' ' + r1(y - h * 0.28) + ' ' + x + ' ' + y + 'z';
  }
  // A four-point sparkle around (x, y) with radius r
  const sparkle = (x, y, r) => 'M' + x + ' ' + (y - r) + 'Q' + x + ' ' + y + ' ' + (x + r) + ' ' + y +
    'Q' + x + ' ' + y + ' ' + x + ' ' + (y + r) + 'Q' + x + ' ' + y + ' ' + (x - r) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y - r) + 'z';
  // A steam curl rising from (x, y), h high
  const curl = (x, y, h) => {
    const s = h / 11;
    return 'M' + x + ' ' + y + 'c' + r1(-2 * s) + ' ' + r1(-2 * s) + ' ' + r1(2 * s) + ' ' + r1(-3.6 * s) + ' 0 ' + r1(-6 * s) +
      'c' + r1(-1.6 * s) + ' ' + r1(-1.6 * s) + ' 0 ' + r1(-3 * s) + ' 0 ' + r1(-4.4 * s);
  };
  // A pill (rounded bar) at (x, y) with width w and height h
  const pill = (x, y, w, h) => { const r = h / 2; return 'M' + r1(x + r) + ' ' + y + 'h' + r1(w - h) + 'a' + r + ' ' + r + ' 0 0 1 0 ' + h + 'h' + r1(h - w) + 'a' + r + ' ' + r + ' 0 0 1 0 ' + (-h) + 'z'; };

  // Big cut of beef above charcoal. The grill and sear stay fixed while different flames move.
  function grill(g) {
    g.append(
      glow(24,24,19),
      moving('fx-lit fx-flame fx-keep c-fire heat-left', 'M7 30C0 23 6 18 4 12Q9 13 10 18Q14 12 12 6Q22 14 18 24L20 32Z','flame',2),
      moving('fx-lit fx-flame fx-keep c-fire heat-main','M12 28C9 19 24 13 20 4C31 6 32 14 30 19Q34 19 37 11C47 23 36 30 31 32Z','flame',0),
      moving('fx-lit fx-flame fx-keep c-core heat-core','M8 28Q6 22 12 16L14 21Q18 13 21 11L21 14Q28 11 24 7C32 11 28 20 37 14L40 26Z','flame',1),
      moving('fx-lit fx-flame fx-keep c-fire heat-side','M31 23Q30 18 35 12Q38 8 36 4Q42 8 41 16L44 13Q48 23 42 29Z','flame',3),
      moving('fx-lit fx-keep fx-cinder c-fire',tongue(16,15,4),'ember',0),
      moving('fx-lit fx-keep fx-cinder c-fire',tongue(34,13,4),'ember',1),
      solid('iron','M6 34H42L39 38Q38 40 35 40H13Q10 40 9 38Z'),
      ink('M5 34H43M15 40L13 43M33 40L35 43'),
      moving('fx-lit fx-coal fx-keep c-fire','M12 36H36L34 38H14Z','ember',1),
      group('fx-steak',[
        solid('crust','M6 29C6 23 10 19 16 18C20 17 21 15 28 15C39 15 44 22 42 29Q40 36 31 34L24 33C17 32 6 38 6 29Z'),
        solid('fat','M5.5 27C5.5 21 10 18 17 17C23 16 23 13 30 13C39 13 44 20 42 26C40 31 35 32 29 30Q24 28 18 30Q7 34 5.5 27Z'),
        flat('steak','M9 26Q8 21 17 20C23 19 25 15 31 16Q42 18 39 25Q37 30 30 27C23 24 20 28 15 28Q9 30 9 26Z'),
        ink('M14 23l4 3M20 20l5 5M26 18l4 4','fx-char'),
        flat('fat','M30 22c-1-3 5-5 7-1s-5 7-7 1Z'),
        flat('crust','M32 22c-.5-1.4 2.4-2 3-.6s-2.5 2.5-3 .6Z')
      ])
    );
  }
  const DRAW = {
    // ---- the eight shops ----
    // 카페 A (커피, 라떼, 조용한 곳): a latte cup on a saucer from a little above, a heart in the foam, soft steam
    latte(g) {
      g.append(
        moving('fx-lit fx-steam fx-keep', curl(19.5, 15, 9), 'steam', 0),
        moving('fx-lit fx-steam fx-keep', curl(26.5, 14, 10), 'steam', 1),
        el('ellipse', { class: 'fx-ink c-cream', cx: 24, cy: 35.5, rx: 18, ry: 5 }),
        ink('M34.6 24h1.6a3.8 3.8 0 0 1 0 7.6h-2.8'),
        solid('butter', 'M13 23c0 7.6 4.6 12.5 11 12.5s11-4.9 11-12.5z'),
        el('ellipse', { class: 'fx-ink c-latte', cx: 24, cy: 23, rx: 11, ry: 4 }),
        flat('cream', 'M24 25.4c-2.4-1.3-3.5-2.3-3.5-3.4a1.75 1.75 0 0 1 3.5-.3a1.75 1.75 0 0 1 3.5.3c0 1.1-1.1 2.1-3.5 3.4z', 'fx-love')
      );
    },
    // B. Strawberry shortcake, round sponge, icing and a birthday light.
    slice(g) {
      g.append(
        el('ellipse',{class:'fx-ink c-pink',cx:24,cy:37,rx:19,ry:5}),
        solid('sponge','M8 22H40V35C40 41 8 41 8 35Z'),
        flat('jam','M9 29Q23 34 39 29V33Q24 38 9 33Z'),
        flat('icing','M9 29Q24 33 39 29V31Q24 35 9 31Z'),
        solid('icing','M7 21C7 13 41 13 41 21V26Q40 30 36 28C34 26 34 36 28 32Q26 30 25 29Q23 28 21 30Q17 32 15 28C13 24 9 32 7 26Z'),
        flat('pink','M9 21Q17 17 24 21T39 20Q36 26 23 24T9 21Z'),
        glow(15.5,10,6),
        solid('mint','M13.5 20V13H17.5V20Z'),
        moving('fx-lit fx-keep fx-flame c-fire','M15.5 13C9 12 12 7 16.5 3C16 8 23 11 15.5 13Z','flame',0),
        moving('fx-lit fx-keep fx-flame c-core',tongue(15.5,13,5),'flame',2),
        group('fx-strawberry',[
          solid('jam','M22 13C22 6 36 6 36 13C36 16 32 22 29 22Q22 19 22 13Z'),
          solid('leaf','M29 9Q24 8 24 5Q28 5 29 7Q31 4 35 5Q34 9 29 9Z'),
          flat('icing','M25 13a1 1 0 1 0 2 0a1 1 0 1 0-2 0M31 13a1 1 0 1 0 2 0a1 1 0 1 0-2 0M28 17a1 1 0 1 0 2 0a1 1 0 1 0-2 0')
        ]),
        moving('fx-lit fx-spark fx-keep c-fire',sparkle(40,10,4),'spark',1)
      );
    },
    // 소품점 C (선물, 문구, 엽서): a gift box with a ribbon bow and a small four-point sparkle
    gift(g) {
      g.append(
        moving('fx-lit fx-spark fx-keep c-fire', sparkle(39.5, 9, 4.5), 'spark', 0),
        moving('fx-lit fx-spark c-fire fx-detail', sparkle(8.5, 13.5, 2.6), 'spark', 1),
        solid('sage', 'M11 23h26v15a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2z'),
        solid('sage', 'M10.5 16.5h27a1.5 1.5 0 0 1 1.5 1.5v5H9v-5a1.5 1.5 0 0 1 1.5-1.5z'),
        flat('berry', 'M21.5 17.5h5V39h-5z'),
        ink('M9 23h30'),
        group('fx-present',[
          group('fx-bow', [
          solid('berry', 'M24 16.5c-1.8-4.4-7.6-6.6-8.4-3.2c-.5 2.3 3.8 3.2 8.4 3.2z'),
          solid('berry', 'M24 16.5c1.8-4.4 7.6-6.6 8.4-3.2c.5 2.3-3.8 3.2-8.4 3.2z'),
          flat('berry', pill(21.8, 14.2, 4.4, 3.8))
          ])
        ]),
        ink('M42.5 42.5h-37', 'fx-detail')
      );
    },
    // 카페 D (원두, 넓은 곳): a moka pot with steam from its spout
    moka(g) {
      g.append(
        moving('fx-lit fx-steam fx-keep', curl(10.5, 9.5, 8), 'steam', 1),
        moving('fx-lit fx-steam fx-keep', curl(6.5, 11, 7), 'steam', 2),
        ink('M33.4 14h3.1v8.4l-4.3 2.1'),
        solid('iron', 'M21.8 8h4.4v4h-4.4z'),
        solid('steel', 'M10 12h23.5l-3.2 12.5H17.7L15.3 15.6z'),
        solid('iron', 'M16.8 24.5h14.4v2.8H16.8z'),
        solid('steel', 'M17.7 27.3h12.6l3.4 12.7H14.3z'),
        ink('M24 12.5v11.5M24 28v11.5', 'fx-detail'),
        ink('M42.5 42.5h-37', 'fx-detail')
      );
    },
    // E. One rose macaron. A ridged foot on each shell, soft cream between.
    macaron(g) {
      const biscuit=group('fx-biscuit',[
        solid('rose','M6 27H42C43 34 37 39 24 39C11 39 5 34 6 27Z'),
        flat('raspberry','M6 29H42C42 34 35 37 30 37Q35 35 35 32H9Z'),
        solid('icing','M9 21H39C45 21 45 29 39 29H9C3 29 3 21 9 21Z'),
        flat('raspberry','M7 29q2-1 4 0t4 0t4 0t4 0t4 0t4 0t4 0t6 0q0 4-6 3H10Z'),
        group('fx-shell',[
          solid('rose','M5 20C5 4 43 4 43 20Q43 23 40 23H8Q5 23 5 20Z'),
          flat('raspberry','M6 20q2-3 4-1t4 0t4 0t4 0t4 0t4 0t4 0t4 0t4 0L41 22H7Z'),
          flat('icing','M12 15Q15 11 22 11Q24 12 22 13L14 16Q11 17 12 15Z'),
          flat('raspberry','M29 14a1 1 0 1 0 2 0a1 1 0 1 0-2 0M33 16a1 1 0 1 0 2 0a1 1 0 1 0-2 0')
        ])
      ]);
      biscuit.setAttribute('transform','rotate(-18 24 24)');
      g.append(group('fx-bob fx-keep',[biscuit],'bob',0),
        moving('fx-lit fx-spark fx-keep c-fire',sparkle(9,10,4.4),'spark',1),
        moving('fx-lit fx-spark fx-keep c-fire',sparkle(41,34,3.5),'spark',0));
    },
    grill(g) { grill(g); },
    // G. A small teddy with stitched ears and a teal bow.
    teddy(g) {
      const disk=(x,y,r,c,outline=true)=>el('circle',{class:(outline?'fx-ink':'fx-flat')+' c-'+c,cx:x,cy:y,r});
      g.append(
        group('fx-sway fx-keep',[
          disk(11,12,7,'honey'),disk(37,12,7,'honey'),
          disk(11,12,3.6,'pink',false),disk(37,12,3.6,'pink',false),
          solid('honey','M7 24C7 13 15 8 24 8S41 13 41 24C41 34 33 37 24 37S7 34 7 24Z'),
          flat('cream','M14 27C14 18 34 18 34 27C34 36 14 36 14 27Z'),
          group('fx-eyes',[disk(16,21,2,'cocoa',false),disk(32,21,2,'cocoa',false)]),
          flat('cocoa','M20.8 25C20.8 22 27.2 22 27.2 25Q24 30 20.8 25Z'),
          ink('M24 27V28Q22 31 20 29M24 28Q26 31 28 29','fx-smile'),
          disk(12.5,26,2.2,'rose',false),disk(35.5,26,2.2,'rose',false)
        ],'sway',0),
        solid('mint','M23 38C12 30 13 44 17 43L24 40L31 43C36 44 36 30 25 38Z'),
        disk(24,38.5,2.7,'leaf')
      );
    },
    // 카페 H (핸드드립): a pour-over dripper on a glass server, one falling drop, soft steam
    drip(g) {
      const server = 'M15.5 25.5h17l1.6 10.6a3.5 3.5 0 0 1-3.5 4H17.4a3.5 3.5 0 0 1-3.5-4z';
      g.append(
        moving('fx-lit fx-steam fx-keep', curl(20.5, 8, 7), 'steam', 0),
        moving('fx-lit fx-steam', curl(27.5, 8.5, 7.5), 'steam', 2),
        flat('glass', server),
        flat('coffee', 'M14.6 32.5h18.8l.8 4.2a3.2 3.2 0 0 1-3.2 3.4H17a3.2 3.2 0 0 1-3.2-3.4z'),
        timed(el('path', { class: 'fx-lit fx-drop fx-keep c-coffee', d: 'M24 24C27 27 28 31 24 31S21 27 24 24Z' }), 'drop', 0),
        ink(server),
        ink('M33.3 28.2h1.5a2.6 2.6 0 0 1 0 5.2h-.8'),
        solid('clay', 'M18 21.6h12v3.9H18z'),
        solid('clay', 'M12 10h24l-6.4 11.6H18.4z'),
        ink('M20.6 13.6l1.6 5M27.4 13.6l-1.6 5', 'fx-detail')
      );
    },

    // ---- the pictures of the kinds, for every other shop ----
    // food: a grilled steak
    food(g) { grill(g); },
    // cafe: a cup on a saucer with three steam curls
    cafe(g) {
      g.append(
        moving('fx-lit fx-steam', curl(17.5, 19.5, 11), 'steam', 0),
        moving('fx-lit fx-steam fx-keep', curl(23, 19.5, 11), 'steam', 1),
        moving('fx-lit fx-steam', curl(28.5, 19.5, 11), 'steam', 2),
        ink('M35.5 26h1.25a4.25 4.25 0 0 1 0 8.5H34.2'),
        solid('clay', 'M10.5 23.5h25v6a9 9 0 0 1-9 9h-7a9 9 0 0 1-9-9z'),
        ink('M13 28h20', 'fx-detail'),
        ink('M7 42h32')
      );
    },
    // dessert: a round cake with icing and one candle
    dessert(g) {
      let icing = 'M10 26h28v4.6';
      for (let i = 0; i < 4; i++) icing += 'c-1.75 0-1.75 2.2-3.5 2.2s-1.75-2.2-3.5-2.2';
      icing += 'z';
      g.append(
        glow(24.2, 10.5, 7),
        moving('fx-lit fx-flame fx-keep c-fire', tongue(24, 16, 8.5), 'flame', 0),
        solid('mint', 'M22.5 26v-8.5h3V26z'),
        ink('M24 17.5V16'),
        solid('butter', 'M10 26h28v12.5a1.5 1.5 0 0 1-1.5 1.5h-25a1.5 1.5 0 0 1-1.5-1.5z'),
        solid('pink', icing),
        ink('M5 42.5h38')
      );
    },
    // goods: a small table lamp that glows, with two sparkles
    goods(g) {
      g.append(
        timed(el('path', { class: 'fx-glow fx-lamp fx-keep', d: 'M15.5 28h17l4.5 10.5h-26z' }), 'glow', 0),
        moving('fx-lit fx-spark c-fire', sparkle(9.5, 13, 4), 'spark', 0),
        moving('fx-lit fx-spark c-fire fx-detail', sparkle(39, 9.5, 3), 'spark', 1),
        ink('M24 27.5V39'),
        solid('butter', 'M17.5 13.5h13L35 27.5H13z'),
        solid('iron', pill(17.5, 39, 13, 3))
      );
    }
  };

  function picture(kind, state, id) {
    const sub = subjectOf(kind, id);
    const s = STATES.indexOf(state) >= 0 ? state : 'off';
    const attrs = { class: 'icon fx fx-' + sub.kind + ' fx-' + sub.draw + ' is-' + s, viewBox: '0 0 48 48', 'aria-hidden': 'true', focusable: 'false', 'data-kind': sub.kind };
    if (sub.shop) attrs['data-shop'] = sub.shop;
    const svg = el('svg', attrs);
    const g = el('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    DRAW[sub.draw](g);
    svg.appendChild(g);
    return svg;
  }

  // One small burst of sparks over a picture that catches fire (or at the tip of a meter)
  function burst(host, cx, cy, r, delay) {
    if (!host || typeof document === 'undefined') return;
    const svg = host.namespaceURI === NS ? host : null;
    const b = el('g', { class: 'fx-burst', 'aria-hidden': 'true' });
    if (delay) b.setAttribute('style', '--fx-in:' + delay + 'ms');
    for (let i = 0; i < 6; i++) {
      const a = el('g', { transform: 'rotate(' + (i * 60 + 15) + ' ' + cx + ' ' + cy + ')' });
      a.appendChild(el('path', { class: 'fx-spk', d: 'M' + cx + ' ' + r1(cy - r) + 'v-3' }));
      b.appendChild(a);
    }
    if (svg) svg.appendChild(b);
    setTimeout(() => b.remove(), (delay || 0) + 760);
  }

  function setState(svg, state, delay, share) {
    if (svg && svg.setAttribute && typeof share === 'number') {
      const level = state === 'off' ? 'quiet' : share >= 1 ? 'full' : share >= .8 ? 'near' : 'rising';
      if (svg.getAttribute('data-demand') !== level) svg.setAttribute('data-demand', level);
    }
    if (!svg || !svg.classList) return;
    const was = STATES.find((s) => svg.classList.contains('is-' + s)) || 'off';
    if (was === state) return;
    STATES.forEach((s) => svg.classList.toggle('is-' + s, s === state));
    // The moment of the result: a shop that catches fire now plays the ignite once and throws a few sparks
    if (state === 'on' && typeof delay === 'number') {
      svg.style.setProperty('--fx-in', delay + 'ms');
      svg.classList.add('is-igniting');
      burst(svg, 24, 22, 17, delay);
      setTimeout(() => svg.classList.remove('is-igniting'), delay + 700);
    }
  }

  // ---------- on the screen ----------
  const L = () => A.alley;
  function info(st, view) {
    const counts = (view && view.counts) || L().counts(st);
    // While the lights play, the pictures wait; they catch fire when the result stands
    const res = st.result && !(view && view.play) && (st.phase === 'result' || st.phase === 'report') ? st.result : null;
    return { counts, res };
  }
  function byLabel(st) {
    const m = {};
    st.shops.forEach((s) => { m[L().label(s)] = s; });
    return m;
  }

  // (c) Ember at the tip of a row's meter: grows with the share, a small lively flame one short of the
  // number, a full flame at the number; the moment the number is reached it bursts once into sparks
  function ember(meter, n, m, before) {
    if (!meter) return;
    let e = meter.querySelector('.fx-ember');
    const tips = meter.querySelectorAll('.sq.is-on');
    const at = tips.length ? tips[tips.length - 1] : null;
    if (!at) { if (e) e.remove(); return; }
    if (!e) {
      e = document.createElement('span');
      e.className = 'fx-ember';
      e.setAttribute('aria-hidden', 'true');
      const s = el('svg', { viewBox: '0 0 12 16', focusable: 'false' });
      s.appendChild(el('path', { class: 'fx-ember-flame', d: tongue(6, 15, 13) }));
      s.appendChild(el('circle', { class: 'fx-ember-dot', cx: 6, cy: 12, r: 3 }));
      e.appendChild(s);
    }
    if (e.parentNode !== at) at.appendChild(e);
    e.style.setProperty('--fx-share', shareOf(n, m).toFixed(2));
    const heat = heatOf(n, m);
    e.classList.toggle('is-full', heat === 'full');
    e.classList.toggle('is-hot', heat === 'hot');
    if (reached(before, n, m)) {
      // 불꽃이 터지는 줄은 목록 칸 안에 다 보이게 먼저 옮긴다(아래 버튼 줄과 흐린 가장자리에 걸리지 않게)
      const row = meter.closest ? meter.closest('.row') : null;
      if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      burst(e.firstChild, 6, 9, 5, 0);
    }
  }

  // (e) a count that changes next to a picture pops once
  function pop(node) {
    if (!node) return;
    node.classList.remove('fx-pop');
    void node.getBoundingClientRect();
    node.classList.add('fx-pop');
    setTimeout(() => node.classList.remove('fx-pop'), 240);
  }

  let lastOpenKey = '';
  const lastN = new Map();
  function sync(st, view) {
    if (!st || !st.shops || typeof document === 'undefined' || !L()) return;
    let x;
    try { x = info(st, view); } catch (e) { return; }
    const shopOf = (id) => st.shops.find((s) => String(s.id) === String(id));
    const order = x.res ? x.res.open.map(String) : [];
    const openKey = order.join(',');
    const ignite = !!openKey && openKey !== lastOpenKey;
    lastOpenKey = openKey;
    const delayOf = (id) => (ignite ? igniteDelay(order.indexOf(String(id))) : undefined);

    // (a) the list rows and their meters
    document.querySelectorAll('.row[data-shop]').forEach((row) => {
      const shop = shopOf(row.getAttribute('data-shop'));
      if (!shop) return;
      const n = x.counts[shop.id] || 0;
      const before = lastN.get(String(shop.id));
      setState(row.querySelector('.row-icon .fx'), stateOf(n, shop.m, x.res, shop.id), delayOf(shop.id), shareOf(x.counts[shop.id] || 0, shop.m));
      ember(row.querySelector('.meter'), n, shop.m, before);
      if (typeof before === 'number' && before !== n) pop(row.querySelector('.row-count'));
    });
    st.shops.forEach((s) => lastN.set(String(s.id), x.counts[s.id] || 0));

    // (b) the shop card, larger, with the shop's own picture
    const card = document.querySelector('.card');
    if (card) {
      const shop = view && view.card != null ? shopOf(view.card) : null;
      let box = card.querySelector('.fx-card');
      if (!shop) { if (box) box.remove(); } else {
        const key = shop.id + ':' + shop.trade;
        if (!box || box.getAttribute('data-key') !== key) {
          if (box) box.remove();
          box = document.createElement('span');
          box.className = 'fx-card';
          box.setAttribute('data-kind', shop.trade);
          box.setAttribute('data-key', key);
          box.setAttribute('role', 'img');
          const pic = picture(shop.trade, 'off', shop.id);
          const words = A.copy.fx || {};
          box.setAttribute('aria-label', (pic.getAttribute('data-shop') && words[shop.id]) || words[shop.trade] || '');
          box.appendChild(pic);
          const head = card.querySelector('.card-head');
          if (head) head.insertBefore(box, head.firstChild);
        }
        setState(box.firstChild, stateOf(x.counts[shop.id] || 0, shop.m, x.res, shop.id), delayOf(shop.id), shareOf(x.counts[shop.id] || 0, shop.m));
      }
    }

    // (d) the result: opening shops catch fire one after the other; closed shops stay calm
    if (x.res) {
      const names = byLabel(st);
      const mark = (li, shop, state) => {
        let pic = li.querySelector(':scope > .fx-mark');
        const fresh = !pic;
        if (!pic) {
          pic = document.createElement('span');
          pic.className = 'fx-mark';
          pic.setAttribute('aria-hidden', 'true');
          pic.appendChild(picture(shop.trade, 'off', shop.id));
          li.insertBefore(pic, li.firstChild);
        }
        setState(pic.firstChild, state, state === 'on' && fresh ? igniteDelay(order.indexOf(String(shop.id))) : undefined, shareOf(x.counts[shop.id] || 0, shop.m));
      };
      document.querySelectorAll('.open-list > li').forEach((li) => {
        const shop = names[(li.textContent || '').trim()];
        if (shop) mark(li, shop, 'on');
      });
      document.querySelectorAll('.off-list > li').forEach((li) => {
        const nm = li.querySelector('.row-name');
        const shop = nm ? names[(nm.textContent || '').trim()] : null;
        if (shop) mark(li, shop, 'off');
      });
    }
  }

  A.fx = { picture, setState, sync, stateOf, shareOf, igniteDelay, heatOf, reached, subjectOf, KINDS, STATES, SHOPS };
  if (typeof module !== 'undefined') module.exports = A.fx;
})(globalThis.Alley = globalThis.Alley || {});
