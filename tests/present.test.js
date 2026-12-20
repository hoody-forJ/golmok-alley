// 발표 키(js/present.js)의 mount: 4로 부른 큰 QR은 마우스나 손가락으로 무엇이든 누르면 거둔다.
// 화면 없이 document를 흉내 내고, main.js처럼 '방이 열리면 부름이 남아 있을 때만 판을 연다'를 따라 한다.
const test = require('node:test');
const assert = require('node:assert/strict');

function fakeDocument() {
  const on = { keydown: [], pointerdown: [] };
  const closeBtn = { clicks: 0, click() { this.clicks += 1; } };
  const doc = {
    on, closeBtn, boardOpen: false,
    addEventListener(type, fn, capture) { (on[type] = on[type] || []).push({ fn, capture: capture === true }); },
    querySelectorAll: () => [],
    querySelector(sel) { return sel === '.board:not([hidden]) .board-close' && doc.boardOpen ? closeBtn : null; },
    activeElement: null,
    contains: () => true
  };
  return doc;
}
const el = (inBoard) => ({ tagName: 'DIV', closest: (sel) => (sel === '.board' && inBoard ? {} : null) });

function setup() {
  const doc = fakeDocument();
  globalThis.document = doc;
  delete require.cache[require.resolve('../js/present.js')];
  const present = require('../js/present.js');
  // main.js와 같은 꼴: 4는 부름을 남기고, 방이 열리면(status open) 부름이 있을 때만 판을 연다
  const app = { bigQr: false, board: false, status: 'lost', log: [] };
  const act = new Proxy({}, { get: (_, k) => () => app.log.push(k) });
  const d = { act, judged: () => false, openQr() { app.bigQr = true; }, closeQr() { app.bigQr = false; } };
  app.online = () => { app.status = 'open'; if (app.bigQr) { app.bigQr = false; app.board = true; } };
  present.mount(d);
  const key = (k) => doc.on.keydown.forEach((x) => x.fn({ key: k, target: { tagName: 'BODY' }, preventDefault() {} }));
  const tap = (inBoard) => doc.on.pointerdown.forEach((x) => x.fn({ target: el(inBoard) }));
  return { doc, app, key, tap };
}

test.after(() => { delete globalThis.document; });

test('present: key 4 while offline, then a tap elsewhere, then the room opens: the board stays closed', () => {
  const { doc, app, key, tap } = setup();
  assert.equal(doc.on.pointerdown.length, 1);
  assert.equal(doc.on.pointerdown[0].capture, true, 'the listener captures, so a button that stops the event still withdraws the board');
  key('4');
  assert.equal(app.bigQr, true, 'key 4 leaves a pending board');
  tap(false);
  assert.equal(app.bigQr, false, 'a tap outside the board withdraws it');
  app.online();
  assert.equal(app.board, false, 'coming back online pops nothing over the scene');
});

test('present: without a tap the pending board still opens when the room opens', () => {
  const { app, key } = setup();
  key('4');
  app.online();
  assert.equal(app.board, true);
});

test('present: a tap inside the board keeps it; a tap outside an open board closes it', () => {
  const { doc, app, key, tap } = setup();
  key('4');
  tap(true);
  assert.equal(app.bigQr, true, 'a tap inside the board does not withdraw it');
  doc.boardOpen = true;
  tap(true);
  assert.equal(doc.closeBtn.clicks, 0, 'inside: stays open');
  tap(false);
  assert.equal(doc.closeBtn.clicks, 1, 'outside: closed through its own close button');
  doc.boardOpen = false;
  tap(false);
  assert.equal(doc.closeBtn.clicks, 1, 'nothing to close when no board is open');
});

test('present: mount works without closeQr', () => {
  const doc = fakeDocument();
  globalThis.document = doc;
  delete require.cache[require.resolve('../js/present.js')];
  const present = require('../js/present.js');
  present.mount({ act: {}, judged: () => false, openQr() {} });
  assert.doesNotThrow(() => doc.on.pointerdown.forEach((x) => x.fn({ target: null })));
});
