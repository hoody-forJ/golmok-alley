// 노트북(가게 화면)과 휴대폰을 진짜 js/main.js와 js/room.js로 여럿 띄워 tools/room-server.mjs 위에서 순서를 시험한다.
// 기기마다 따로 된 vm 환경을 쓰고, 화면(A.ui)과 그림은 없는 것으로 둔다. 새로 고침은 같은 sessionStorage로 기기를 다시 띄운다.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const FILES = ['brand', 'copy', 'engine', 'suggest', 'place', 'alley', 'room'].map((f) => path.join(ROOT, 'js', f + '.js'));
const SOURCES = FILES.map((f) => new vm.Script(fs.readFileSync(f, 'utf8'), { filename: f }));
const MAIN = new vm.Script(fs.readFileSync(path.join(ROOT, 'js', 'main.js'), 'utf8'), { filename: 'main.js' });
const FAST = {
  publish: 60, maxPublish: 800, life: 1500, away: 5000, answer: 1200, heartbeat: 4000, connect: 2500,
  probe: 800, backoffMin: 80, backoffMax: 600, spread: 150, recount: 300, sweep: 500
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await sleep(20);
  }
  assert.fail('timed out after ' + ms + ' ms: ' + what);
}

let server;
const devices = new Set();

function memoryStore(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    raw: m
  };
}

// 기기 하나: { hash, store } 를 받아 앱을 띄운다
function device(name, opts) {
  const o = opts || {};
  const store = o.store || memoryStore();
  const dev = { name, store, timers: new Set(), sockets: new Set(), listeners: {}, docListeners: {}, asleep: false, dead: false, last: null, act: null };
  const href = server.url + '/index.html' + (o.hash || '');
  const ctx = {
    console, URLSearchParams, JSON, Math, Date, Promise, AbortController, Uint8Array, Uint32Array,
    crypto: webcrypto, performance,
    sessionStorage: store,
    localStorage: o.local || memoryStore(),
    location: { protocol: 'http:', href, hash: o.hash || '', pathname: '/index.html', search: '' },
    history: { pushState() {}, replaceState() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout(fn, ms) {
      const id = setTimeout(() => { dev.timers.delete(id); if (!dev.dead) fn(); }, ms);
      dev.timers.add(id);
      return id;
    },
    clearTimeout(id) { clearTimeout(id); dev.timers.delete(id); },
    requestAnimationFrame(fn) { return ctx.setTimeout(() => fn(performance.now()), 16); },
    cancelAnimationFrame(id) { ctx.clearTimeout(id); },
    WebSocket: function TrackedSocket(url) {
      if (dev.asleep || dev.dead) throw new Error('no network');
      const ws = new WebSocket(url);
      dev.sockets.add(ws);
      return ws;
    },
    fetch(url, init) {
      if (dev.asleep || dev.dead) return Promise.reject(new Error('no network'));
      return fetch(url, init);
    },
    addEventListener(type, fn) { (dev.listeners[type] = dev.listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { dev.listeners[type] = (dev.listeners[type] || []).filter((f) => f !== fn); },
    document: {
      visibilityState: 'visible',
      getElementById: () => ({}),
      addEventListener(type, fn) { (dev.docListeners[type] = dev.docListeners[type] || []).push(fn); },
      removeEventListener(type, fn) { dev.docListeners[type] = (dev.docListeners[type] || []).filter((f) => f !== fn); }
    }
  };
  ctx.WebSocket.prototype = WebSocket.prototype;
  ctx.window = ctx;
  vm.createContext(ctx);
  SOURCES.forEach((s) => s.runInContext(ctx));
  const A = ctx.Alley;
  A.guest = {};
  A.roomConfig = { url: server.url, key: 'flow-test-key' };
  Object.assign(A.room.timing, FAST, o.timing || {});
  // 화면 대신 마지막 상태와 보기만 적어 둔다
  A.ui = {
    init(root, act) { dev.act = act; return { sceneHost: null }; },
    update(state, view) { dev.last = { state, view: JSON.parse(JSON.stringify(view)) }; return false; },
    tick() {}, focusTitle() {}, announceTitle() {}, announce() {}, setClock() {}, screenKey: () => '',
    openCard() {}, closeCard() {}, inset: () => 0, openSources() {}, scrollToReal() {}
  };
  MAIN.runInContext(ctx);
  dev.A = A;
  dev.ctx = ctx;
  dev.fire = (type, e) => (dev.listeners[type] || []).slice().forEach((f) => f(e || {}));
  dev.state = () => dev.last.state;
  dev.view = () => dev.last.view;
  dev.visitor = () => dev.last.view.visitor;
  dev.myPledge = () => dev.last.state.pledges[dev.visitor()] || null;
  // 꺼진다: 떠날 때 알림(pagehide)을 보내고 모든 타이머와 연결을 끊는다
  dev.kill = (polite) => {
    if (dev.dead) return;
    if (polite !== false) dev.fire('pagehide', { persisted: false });
    dev.dead = true;
    dev.timers.forEach((id) => clearTimeout(id));
    dev.timers.clear();
    dev.sockets.forEach((ws) => { try { ws.close(); } catch (e) { /* 이미 닫힘 */ } });
    devices.delete(dev);
  };
  // 잠든다: 망이 끊기고 화면이 꺼진다. 깨어나면 다시 잇는다
  dev.sleep = () => {
    dev.asleep = true;
    ctx.document.visibilityState = 'hidden';
    (dev.docListeners.visibilitychange || []).forEach((f) => f());
    dev.sockets.forEach((ws) => { try { ws.close(); } catch (e) { /* 이미 닫힘 */ } });
    dev.sockets.clear();
  };
  dev.wake = () => {
    dev.asleep = false;
    ctx.document.visibilityState = 'visible';
    (dev.docListeners.visibilitychange || []).forEach((f) => f());
  };
  devices.add(dev);
  return dev;
}

// 가게 화면을 17시 예약(가게 역할)까지 데려가 방을 연다
async function laptopInRoom(store, timing) {
  const lap = device('laptop', { store, timing });
  if (!lap.view().owner) {
    lap.act.owner();
    lap.act.submit();
  }
  if (lap.state().role !== 'shop') lap.act.role('shop');
  await until(() => lap.view().room.mode === 'host' && lap.view().room.status === 'open', 4000, 'laptop room open');
  return lap;
}
const phoneOf = (lap, store, timing, local) => device('phone', { hash: '#r=' + lap.view().room.code + '&at=r1', store, timing, local });
const phonePledges = (lap) => Object.keys(lap.state().pledges).filter((v) => v !== lap.visitor());
async function readyPhone(lap, store, timing, local) {
  const ph = phoneOf(lap, store, timing, local);
  await until(() => ph.view().room.ready && ph.view().room.status === 'open', 4000, 'phone ready');
  return ph;
}
async function pledged(lap, ph, shop) {
  ph.act.pledge(shop);
  await until(() => lap.state().pledges[ph.visitor()] === shop, 3000, 'laptop has the promise ' + shop);
  await until(() => ph.myPledge() === shop && !ph.view().room.early, 3000, 'phone shows the promise ' + shop);
}

test.before(async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'room-server.mjs')).href);
  server = await mod.startServer({ port: 0, app: false });
});
test.afterEach(() => { [...devices].forEach((d) => d.kill(false)); });
test.after(async () => { if (server) await server.close(); });

test('phone joins, waits while the laptop is at the condition, then promises', async () => {
  const lap = await laptopInRoom();
  const ph = await readyPhone(lap);
  assert.equal(ph.view().room.early, false);
  await pledged(lap, ph, 'A');
  assert.equal(lap.view().room.phones, 1);
  await until(() => lap.view().room.people === 1, 3000, 'one phone counted');
  // 가게 화면이 16시 조건으로 돌아가면 휴대폰은 기다리고 예약할 수 없다
  lap.act.phase('condition');
  await until(() => ph.view().room.early === true, 3000, 'phone early');
  ph.act.pledge('D');
  await sleep(300);
  assert.equal(ph.myPledge(), 'A');
  assert.equal(lap.state().pledges[ph.visitor()], 'A');
});

test('laptop restarts while a phone sleeps: same room, new evening, the old promise counts nowhere', async () => {
  const lap = await laptopInRoom();
  const code = lap.view().room.code;
  const ph = await readyPhone(lap);
  await pledged(lap, ph, 'A');
  ph.sleep();
  await sleep(200);
  lap.act.restart();
  assert.equal(lap.view().room.mode, 'host');
  assert.equal(lap.view().room.code, code);
  assert.equal(phonePledges(lap).length, 0);
  lap.act.owner();
  lap.act.submit();
  lap.act.role('shop');
  ph.wake();
  await until(() => ph.view().room.status === 'open' && ph.state().phase === 'pledge' && !ph.view().room.early && ph.myPledge() === null, 5000, 'phone back in the new evening');
  // 몇 번의 인사와 살아 있다는 신호가 지나가도 지난 예약은 돌아오지 않는다
  await sleep(2200);
  assert.equal(phonePledges(lap).length, 0);
  assert.equal(ph.myPledge(), null);
  await pledged(lap, ph, 'D');
});

test('laptop reloads in every phase: the room opens again at once, phones come back, counts are right', async () => {
  const store = memoryStore();
  let lap = await laptopInRoom(store);
  const code = lap.view().room.code;
  const ph = await readyPhone(lap);
  await pledged(lap, ph, 'B');
  const steps = [
    ['pledge', () => {}],
    ['result', (l) => l.act.judge()],
    ['report', (l) => l.act.report()],
    ['condition', (l) => l.act.phase('condition')]
  ];
  for (const [phase, move] of steps) {
    move(lap);
    assert.equal(lap.state().phase, phase);
    await sleep(150);
    lap.kill();
    await until(() => ph.view().room.status === 'gone', 2000, 'phone told at once (' + phase + ')');
    lap = device('laptop', { store });
    assert.equal(lap.state().phase, phase);
    assert.equal(lap.view().room.mode, 'host', 'host again in ' + phase);
    assert.equal(lap.view().room.code, code);
    await until(() => ph.view().room.status === 'open', 3000, 'phone back (' + phase + ')');
    await until(() => lap.view().room.people === 1, 3000, 'phone counted again (' + phase + ')');
    assert.equal(lap.state().pledges[ph.visitor()], 'B');
  }
  assert.equal(ph.view().room.early, true);
});

test('a phone joins before the laptop has opened the room', async () => {
  const store = memoryStore();
  const code = 'Q7Q7Q7';
  store.setItem('night-alley:v1', JSON.stringify({ room: code }));
  const ph = device('phone', { hash: '#r=' + code + '&at=r2' });
  await until(() => ph.view().room.status === 'gone', 3000, 'gone without a laptop');
  assert.equal(ph.view().room.ready, false);
  ph.act.pledge('A');
  assert.equal(ph.myPledge(), null);
  // 노트북이 저장된 코드로 첫 화면을 연다: 방이 바로 열리고, 조건을 정하는 동안에는 휴대폰이 기다린다
  const lap = device('laptop', { store });
  assert.equal(lap.state().phase, 'pledge');
  lap.act.owner();
  await until(() => ph.view().room.status === 'open' && ph.view().room.ready, 3000, 'phone sees the laptop');
  await until(() => ph.view().room.early === true, 3000, 'phone waits for the condition');
  ph.act.pledge('A');
  await sleep(300);
  assert.equal(ph.myPledge(), null);
  assert.equal(phonePledges(lap).length, 0);
  lap.act.submit();
  await until(() => !ph.view().room.early, 3000, 'phone may promise');
  await pledged(lap, ph, 'A');
});

test('a promise pressed between 판정하기 and the result is never shown as made unless the laptop has it', async () => {
  const lap = await laptopInRoom();
  const ph = await readyPhone(lap);
  lap.act.judge();
  ph.act.pledge('F');
  await until(() => ph.state().phase === 'result', 3000, 'phone sees the result');
  assert.equal(lap.state().pledges[ph.visitor()], undefined);
  assert.equal(ph.myPledge(), null);
  // 다시 판정하러 예약 단계로 돌아오면 그 예약은 양쪽에 같이 있다
  lap.act.retry();
  await until(() => lap.state().pledges[ph.visitor()] === 'F', 3000, 'laptop takes the late promise');
  await until(() => ph.state().phase === 'pledge' && ph.myPledge() === 'F', 3000, 'phone shows it again');
});

test('two restarts in a row, then a fresh evening works', async () => {
  const lap = await laptopInRoom();
  const ph = await readyPhone(lap);
  await pledged(lap, ph, 'C');
  lap.act.restart();
  lap.act.restart();
  await until(() => ph.view().room.early === false && ph.myPledge() === null, 3000, 'phone forgets');
  lap.act.owner();
  lap.act.submit();
  lap.act.role('shop');
  await until(() => !ph.view().room.early, 3000, 'phone may promise');
  assert.equal(phonePledges(lap).length, 0);
  await pledged(lap, ph, 'E');
  assert.deepEqual(phonePledges(lap).map((v) => lap.state().pledges[v]), ['E']);
});

test('laptop closes and opens again with the stored code; phones were told at once', async () => {
  const store = memoryStore();
  let lap = await laptopInRoom(store);
  const ph = await readyPhone(lap);
  await pledged(lap, ph, 'D');
  lap.kill();
  await until(() => ph.view().room.status === 'gone', 1500, 'gone at once');
  // 끊긴 동안에는 예약할 수 없다
  ph.act.pledge('A');
  assert.equal(ph.myPledge(), 'D');
  await sleep(500);
  lap = device('laptop', { store });
  await until(() => ph.view().room.status === 'open', 3000, 'phone back');
  assert.equal(lap.state().pledges[ph.visitor()], 'D');
  assert.equal(ph.myPledge(), 'D');
});

test('scanning the QR again opens a new tab: the same person still counts once', async () => {
  const lap = await laptopInRoom();
  const local = memoryStore();
  let ph = await readyPhone(lap, undefined, undefined, local);
  await pledged(lap, ph, 'A');
  ph.kill();
  ph = await readyPhone(lap, undefined, undefined, local);
  await until(() => ph.myPledge() === 'A', 3000, 'the earlier promise shows in the new tab');
  await pledged(lap, ph, 'D');
  assert.equal(phonePledges(lap).length, 1);
  // 다른 휴대폰은 다른 사람이다
  const other = await readyPhone(lap);
  await pledged(lap, other, 'A');
  assert.equal(phonePledges(lap).length, 2);
});

test('an old phone of another evening: its promise does not come back, a dead link shows gone', async () => {
  const pstore = memoryStore();
  const lap = await laptopInRoom();
  let ph = await readyPhone(lap, pstore);
  await pledged(lap, ph, 'G');
  ph.kill();
  lap.act.restart();
  lap.act.owner();
  lap.act.submit();
  // 같은 탭이 다시 열린다 (같은 저장소, 같은 손님 id)
  ph = await readyPhone(lap, pstore);
  await sleep(600);
  assert.equal(ph.myPledge(), null);
  assert.equal(phonePledges(lap).length, 0);
  // 아무도 없는 방의 링크
  const stale = device('phone', { hash: '#r=Z9Z9Z9&at=r1' });
  await until(() => stale.view().room.status === 'gone', 3000, 'gone');
  stale.act.pledge('A');
  assert.equal(stale.myPledge(), null);
  assert.equal(stale.view().room.ready, false);
});

test('a phone whose connection is lost cannot promise; after reconnecting both sides agree', async () => {
  const lap = await laptopInRoom();
  const ph = await readyPhone(lap);
  ph.sleep();
  await until(() => ph.view().room.status === 'lost', 2000, 'lost');
  ph.act.pledge('A');
  assert.equal(ph.myPledge(), null);
  ph.wake();
  await until(() => ph.view().room.status === 'open', 3000, 'open again');
  await pledged(lap, ph, 'A');
});

test('a quiet room does not chatter: few messages per phone and second', async () => {
  // 살아 있다는 신호를 실제(20초)의 1/5인 4초로 두고 잰다
  const slow = { life: 4000, away: 12000 };
  const lap = await laptopInRoom(undefined, slow);
  const phones = [];
  for (let i = 0; i < 6; i += 1) phones.push(await readyPhone(lap, undefined, slow));
  await sleep(800);
  const before = server.stats().events;
  await sleep(8000);
  const per = (server.stats().events - before) / 8 / phones.length;
  // 휴대폰 한 대가 신호 간격마다 3건 남짓(인사 보냄과 받음, 상태 받음). 실제 20초 간격이면 100대에 초당 약 20건
  assert.ok(per * 4 < 4, 'events per phone and second ' + per.toFixed(2));
});
