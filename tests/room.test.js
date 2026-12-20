// 방 기능(js/room.js)을 시험 서버(tools/room-server.mjs)에 붙여 본다. node의 내장 WebSocket과 fetch를 쓴다.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
globalThis.location = { protocol: 'http:', href: 'http://127.0.0.1:5500/index.html?from=qr#old' };
require(path.join(ROOT, 'js', 'room-config.js'));
const room = require(path.join(ROOT, 'js', 'room.js'));
const A = globalThis.Alley;
const REAL = Object.assign({}, room.timing);
const KEY = 'test-key';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await sleep(15);
  }
  assert.fail('timed out after ' + ms + ' ms: ' + what);
}
function timing(patch) { Object.assign(room.timing, REAL, patch || {}); }

let server;
let codeNo = 0;
const open = []; // 시험이 실패해도 afterEach에서 모두 닫는다
// 시험마다 다른 방 코드 (알파벳 안의 글자만)
function code() {
  codeNo += 1;
  const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  return 'T' + abc[Math.floor(codeNo / 31) % 31] + abc[codeNo % 31] + 'ZZZ';
}
const state = (n, extra) => Object.assign({ v: 1, tag: n, shops: [{ id: 'A', count: n }] }, extra || {});

function makeHost(c) {
  const h = { pledges: [], people: [], statuses: [] };
  h.handle = room.host(c, {
    onPledge: (v, s) => h.pledges.push([v, s]),
    onPeople: (n) => h.people.push(n),
    onStatus: (s) => h.statuses.push(s)
  });
  open.push(h.handle);
  h.last = () => h.statuses[h.statuses.length - 1];
  h.count = () => h.people[h.people.length - 1] || 0;
  return h;
}
function makePhone(c, id) {
  const p = { states: [], statuses: [] };
  p.handle = room.join(c, id, { onState: (s) => p.states.push(s), onStatus: (s) => p.statuses.push(s) });
  open.push(p.handle);
  p.last = () => p.statuses[p.statuses.length - 1];
  p.tag = () => (p.states.length ? p.states[p.states.length - 1].tag : null);
  return p;
}

// 라이브러리를 거치지 않고 주제 하나에 들어가 오가는 글을 모두 본다
function rawListen(topic) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(server.url.replace('http', 'ws') + '/realtime/v1/websocket?apikey=' + KEY + '&vsn=1.0.0');
    const got = [];
    const t = 'realtime:' + topic;
    let ref = 1;
    ws.onerror = () => reject(new Error('raw socket failed'));
    ws.onopen = () => ws.send(JSON.stringify({ topic: t, event: 'phx_join', payload: { config: { broadcast: { ack: false, self: false }, private: false } }, ref: '1', join_ref: '1' }));
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.event === 'phx_reply' && m.ref === '1') {
        const api = {
          got,
          push(event, payload) { ws.send(JSON.stringify({ topic: t, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: String(++ref), join_ref: '1' })); },
          text(s) { ws.send(s); },
          close() { ws.close(); }
        };
        open.push(api);
        resolve(api);
      } else got.push(m);
    };
  });
}
function restPost(body, headers) {
  return fetch(server.url + '/realtime/v1/api/broadcast', {
    method: 'POST', headers: Object.assign({ apikey: KEY, 'Content-Type': 'application/json' }, headers || {}),
    body: typeof body === 'string' ? body : JSON.stringify(body)
  }).then((r) => r.text().then(() => r.status));
}

test.before(async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'room-server.mjs')).href);
  server = await mod.startServer({ port: 0, key: KEY, app: false });
  Object.assign(A.roomConfig, { url: server.url, key: KEY });
});

test.afterEach(() => {
  open.splice(0).forEach((x) => x.close());
});

test.after(async () => {
  Object.assign(A.roomConfig, { url: '', key: '' });
  await server.close();
});

test('empty config: not available and nothing starts', async () => {
  Object.assign(A.roomConfig, { url: '', key: '' });
  assert.equal(room.available(), false);
  const before = server.stats().connections + server.stats().joins;
  const h = room.host('ABC234', { onStatus: () => assert.fail('no status without config') });
  const p = room.join('ABC234', 'v1', { onStatus: () => assert.fail('no status without config') });
  h.publish({ v: 1 });
  p.pledge('A');
  await sleep(200);
  h.close(); p.close();
  assert.equal(server.stats().connections + server.stats().joins, before);
  // 파일로 연 페이지는 공개 주소(publicBase)가 없으면 방이 없다
  const pub = A.roomConfig.publicBase;
  Object.assign(A.roomConfig, { url: server.url, key: KEY, publicBase: '' });
  globalThis.location.protocol = 'file:';
  assert.equal(room.available(), false);
  A.roomConfig.publicBase = pub;
  globalThis.location.protocol = 'http:';
  assert.equal(room.available(), true);
  Object.assign(A.roomConfig, { url: 'ftp://x', key: KEY });
  assert.equal(room.available(), false);
  Object.assign(A.roomConfig, { url: server.url, key: KEY });
});

test('codes, links and parse', () => {
  const seen = new Set();
  for (let i = 0; i < 3000; i++) {
    const c = room.newCode();
    assert.match(c, /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
    for (const ch of c) seen.add(ch);
  }
  assert.equal(seen.size, 31);
  const l = room.link('ABC234');
  assert.equal(l, 'http://127.0.0.1:5500/index.html#r=ABC234');
  assert.deepEqual(room.parse('#r=ABC234'), { code: 'ABC234' });
  assert.deepEqual(room.parse('#r=abc234&at=r1'), { code: 'ABC234' });
  assert.deepEqual(room.parse('r=ABC234'), { code: 'ABC234' });
  for (const bad of [null, undefined, 42, '', '#', '#r=', '#r=ABC1O0', '#r=ABCDEFG', '#x=ABC234', '#r=' + 'A'.repeat(300)]) {
    assert.equal(room.parse(bad), null, String(bad));
  }
});

test('publicBase: a page opened as a file hosts, and phones get the public address', () => {
  const pub = A.roomConfig.publicBase;
  const loc = globalThis.location;
  try {
    // 실제 설정은 index.html의 og:url과 같은 https 주소다
    assert.equal(room.publicBase(), 'https://hoody-forj.github.io/golmok-alley/');
    globalThis.location = { protocol: 'file:', href: 'file:///D:/x/index.html?present=1#r=OLD234' };
    assert.equal(room.available(), true);
    assert.equal(room.link('ABC234'), 'https://hoody-forj.github.io/golmok-alley/#r=ABC234');
    // 시험용으로 이 컴퓨터의 http는 받는다
    for (const ok of ['http://127.0.0.1:8802/', 'http://localhost:8802/app/index.html', ' https://a.example/ ']) {
      A.roomConfig.publicBase = ok;
      assert.ok(room.publicBase(), ok);
      assert.equal(room.available(), true, ok);
      assert.equal(room.link('ABC234'), new URL(ok.trim()).href + '#r=ABC234');
    }
    // 그 밖의 주소는 받지 않는다. 그러면 파일로 연 페이지에는 방이 없다
    for (const bad of ['', '   ', 'http://example.com/', 'http://192.168.0.2/', 'ftp://a.example/', 'javascript:alert(1)', 'file:///D:/x/',
      'https://a.example/?x=1', 'https://a.example/#r=ABC234', 'https://a.example/?', 'https://user:pw@a.example/', '//a.example/', 'a.example', 42, null]) {
      A.roomConfig.publicBase = bad;
      assert.equal(room.publicBase(), null, String(bad));
      assert.equal(room.available(), false, String(bad));
    }
    // http와 https로 연 페이지는 publicBase와 상관없이 지금 주소로 QR을 만든다
    A.roomConfig.publicBase = pub;
    globalThis.location = { protocol: 'https:', href: 'https://b.example/night/index.html?present=1#x' };
    assert.equal(room.available(), true);
    assert.equal(room.link('ABC234'), 'https://b.example/night/index.html#r=ABC234');
    A.roomConfig.publicBase = 'nonsense';
    assert.equal(room.available(), true);
  } finally {
    A.roomConfig.publicBase = pub;
    globalThis.location = loc;
  }
});

test('newcomer joins and gets the state; the host counts people', async () => {
  timing();
  const c = code();
  const h = makeHost(c);
  await until(() => h.last() === 'open', 3000, 'host open');
  assert.deepEqual(h.statuses, ['connecting', 'open']);
  h.handle.publish(state(1));
  await sleep(100);
  const p = makePhone(c, 'visitor-1');
  await until(() => p.tag() === 1, 3000, 'state reaches the newcomer');
  assert.deepEqual(p.statuses, ['connecting', 'open']);
  await until(() => h.count() === 1, 2000, 'host counts one');
  // 늦게 온 손님도 지금 상태를 받는다
  h.handle.publish(state(2));
  const late = makePhone(c, 'visitor-2');
  await until(() => late.tag() === 2 && p.tag() === 2, 3000, 'newest state for both');
  assert.equal(late.states.length, 1, 'the late phone gets only the newest state');
  p.handle.close(); late.handle.close(); h.handle.close();
});

test('a phone that leaves says bye: the host count drops at once and its promise stays', async () => {
  timing();
  const c = code();
  const h = makeHost(c);
  await until(() => h.last() === 'open', 3000, 'host open');
  h.handle.publish(state(1));
  const p = makePhone(c, 'leaver-1');
  const q = makePhone(c, 'stayer-1');
  await until(() => h.count() === 2, 3000, 'host counts two');
  p.handle.pledge('A', null);
  await until(() => h.pledges.some(([v, s]) => v === 'leaver-1' && s === 'A'), 3000, 'promise reached the host');
  const before = h.pledges.length;
  p.handle.close();
  // away is 45 s: a drop within 2 s can only come from the bye message
  await until(() => h.count() === 1, 2000, 'host counts one right after the bye ' + JSON.stringify(h.people));
  await sleep(200);
  assert.equal(h.pledges.length, before, 'the bye does not touch promises');
  // a bye from someone the host never counted changes nothing
  const raw = await rawListen(c + '-up');
  const people = h.people.length;
  raw.push('bye', { v: 'stranger', s: null, q: 1 });
  await sleep(300);
  assert.equal(h.people.length, people, 'no count change for a stranger');
  q.handle.close(); h.handle.close();
});

test('one promise reaches the host once, even with resends and pings', async () => {
  timing({ life: 300, sweep: 200 });
  const c = code();
  const h = makeHost(c);
  h.handle.publish(state(1));
  const p = makePhone(c, 'v-once');
  await until(() => p.tag() === 1, 3000, 'joined');
  p.handle.pledge('A');
  p.handle.pledge('A');
  await sleep(1500); // 핑이 다섯 번쯤 같은 순번을 싣고 간다
  assert.deepEqual(h.pledges, [['v-once', 'A']]);
  // 바로 이어 보낸 두 예약은 어느 쪽이 먼저 닿아도 마지막 것(취소)이 남는다
  p.handle.pledge('B');
  p.handle.pledge(null);
  await until(() => h.pledges.length >= 2 && h.pledges[h.pledges.length - 1][1] === null, 2000, 'change and cancel');
  await sleep(600);
  const n = h.pledges.length;
  assert.ok(n === 2 || n === 3, 'B is either applied once or skipped as older: ' + n);
  assert.deepEqual(h.pledges[n - 1], ['v-once', null]);
  p.handle.pledge(null);
  p.handle.pledge('<b>');
  p.handle.pledge(7);
  await sleep(700);
  assert.equal(h.pledges.length, n, 'nothing new for a repeated cancel or bad ids');
  // 같은 탭을 새로 고쳐 같은 방문자 id로 다시 들어와도 새 예약이 닿는다
  p.handle.close();
  const again = makePhone(c, 'v-once');
  await until(() => again.tag() === 1, 3000, 'joined again');
  again.handle.pledge('C');
  await until(() => h.pledges.length === n + 1, 3000, 'promise after reload');
  assert.deepEqual(h.pledges[n], ['v-once', 'C']);
  again.handle.close(); h.handle.close();
});

test('100 phones: everybody gets the state, promises reach the host once, message counts stay under the limits', async (t) => {
  timing();
  const c = code();
  const h = makeHost(c);
  await until(() => h.last() === 'open', 3000, 'host open');
  const spy = await rawListen(c + '-down');
  h.handle.publish(state(1));
  const startSec = Math.floor(Date.now() / 1000);
  const phones = [];
  // 사람들이 QR을 찍듯 2초에 걸쳐 들어온다
  for (let i = 0; i < 100; i++) {
    phones.push(makePhone(c, 'phone-' + i));
    await sleep(20);
  }
  await until(() => phones.every((p) => p.tag() === 1 && p.last() === 'open'), 10000, 'all phones open with state 1');
  await until(() => h.count() === 100, 5000, 'host counts 100, has ' + h.count());
  const steadySec = Math.floor(Date.now() / 1000) + 1;
  const sub = server.stats().subscribers;
  assert.equal(sub['realtime:' + c + '-up'], 1, 'only the host listens to the promises');
  assert.equal(sub['realtime:' + c + '-down'], 102, '100 phones, the host and the spy listen to the state');

  // 24초 동안 가게 상태가 0.1초마다 바뀌고 손님 40명이 예약한다
  let n = 1;
  const changer = setInterval(() => h.handle.publish(state(++n)), 100);
  for (let i = 0; i < 40; i++) {
    setTimeout(() => phones[i].handle.pledge(i % 2 ? 'A' : 'B'), 200 + i * 250);
  }
  await sleep(24000); // 손님 신호(14~20초)도 한 번 돈다
  clearInterval(changer);
  await until(() => phones.every((p) => p.tag() === n), 8000, 'all phones reach the newest state ' + n);
  assert.equal(h.pledges.length, 40, 'each promise arrives once');
  assert.equal(new Set(h.pledges.map((x) => x[0])).size, 40);
  assert.ok(spy.got.every((m) => m.event === 'broadcast' && m.payload.event === 'state'), 'the state channel carries no promises');
  const sends = spy.got.length;
  const endSec = Math.floor(Date.now() / 1000);

  const st = server.stats();
  const secs = st.seconds.filter((b) => b.s >= startSec && b.s <= endSec);
  const bySec = new Map(secs.map((b) => [b.s, b]));
  const ev = (s) => (bySec.get(s) || { events: 0 }).events;
  // 들어오는 동안은 손님 hello만으로도 초당 100건 가까이 된다. 가게가 조절하는 것은 그다음 구간이다
  let worst10 = 0;
  for (let s = steadySec; s + 9 <= endSec; s++) {
    let sum = 0;
    for (let k = 0; k < 10; k++) sum += ev(s + k);
    worst10 = Math.max(worst10, sum / 10);
  }
  const total = secs.reduce((a, b) => a + b.events, 0);
  const avg = total / (endSec - startSec + 1);
  const maxJoins = Math.max(...secs.map((b) => b.joins));
  t.diagnostic(JSON.stringify({ seconds: endSec - startSec + 1, stateSends: sends, events: total, average: +avg.toFixed(1), worst10s: +worst10.toFixed(1), max1s: Math.max(...secs.map((b) => b.events)), maxJoins1s: maxJoins, perSecond: secs.map((b) => b.events).join(' ') }));
  assert.ok(worst10 < 50, 'after the arrivals every 10 s window is under half of the free limit: ' + worst10);
  assert.ok(avg < 50, 'average under half of the free limit: ' + avg);
  assert.ok(maxJoins < 100, 'joins per second under the limit: ' + maxJoins);
  assert.equal(st.kicked, 0, 'nobody was disconnected for too many messages');
  assert.equal(st.rejected, 0, 'no join was refused');
  // 사람이 많으면 0.4초보다 드물게 보낸다
  assert.ok(sends < 24000 / 400 / 4, 'host slowed down with 100 people: ' + sends + ' sends');

  phones.forEach((p) => p.handle.close());
  await until(() => server.stats().subscribers['realtime:' + c + '-down'] === 2, 3000, 'phones left');
  spy.close();
  h.handle.close();
});

test('a dropped connection recovers by itself with the right state', async () => {
  timing();
  const c = code();
  const h = makeHost(c);
  h.handle.publish(state(1));
  const phones = [1, 2, 3, 4, 5].map((i) => makePhone(c, 'drop-' + i));
  await until(() => phones.every((p) => p.tag() === 1), 4000, 'joined');
  const dropped = server.drop();
  assert.ok(dropped >= 6);
  h.handle.publish(state(2)); // 끊긴 동안 바뀐 상태
  await until(() => h.statuses.includes('lost') && phones.every((p) => p.statuses.includes('lost')), 2000, 'everybody saw the loss');
  await until(() => h.last() === 'open' && phones.every((p) => p.last() === 'open' && p.tag() === 2), 6000, 'everybody back with state 2');
  assert.deepEqual(phones.map((p) => p.states.map((s) => s.tag)), phones.map(() => [1, 2]));
  // 두 번째로 끊겨도 같다
  server.drop({ topic: c + '-down' });
  await sleep(50);
  h.handle.publish(state(3));
  await until(() => phones.every((p) => p.last() === 'open' && p.tag() === 3), 8000, 'back again with state 3');
  phones[0].handle.pledge('C');
  await until(() => h.pledges.length === 1, 3000, 'promise after recovery');
  // 끊긴 사이에 hello를 놓쳤어도 다시 이은 뒤의 hello로 모두 다시 센다
  await until(() => h.count() === 5, 4000, 'host counts all five again, has ' + h.count());
  phones.forEach((p) => p.handle.close()); h.handle.close();
});

test('host gone is noticed: closed, crashed, or never there', async () => {
  timing({ life: 400, away: 1500, answer: 800, sweep: 200 });
  // 가게가 닫으면 bye로 바로 안다
  let c = code();
  let h = makeHost(c);
  h.handle.publish(state(1));
  let p = makePhone(c, 'gone-1');
  await until(() => p.last() === 'open', 3000, 'open');
  h.handle.close();
  const t0 = Date.now();
  await until(() => p.last() === 'gone', 1000, 'gone after bye');
  assert.ok(Date.now() - t0 < 1000);
  p.handle.close();

  // 가게 휴대폰이 꺼지면 (bye 없이) 소식이 끊긴 뒤 hello에 답이 없어 안다
  c = code();
  h = makeHost(c);
  h.handle.publish(state(1));
  p = makePhone(c, 'gone-2');
  await until(() => p.last() === 'open', 3000, 'open');
  await sleep(2500); // 가게가 살아 있는 동안은 gone이 되지 않는다
  assert.equal(p.last(), 'open');
  assert.ok(!p.statuses.includes('gone'));
  server.drop({ topic: c + '-up' });
  h.handle.close();
  await until(() => p.last() === 'gone', 1500 + 800 + 1500, 'gone after silence');
  // 가게가 다시 오면 다시 열린다
  h = makeHost(c);
  h.handle.publish(state(9));
  await until(() => p.last() === 'open' && p.tag() === 9, 4000, 'open again with the new host');
  p.handle.close(); h.handle.close();

  // 가게가 없는 방
  p = makePhone(code(), 'gone-3');
  await until(() => p.last() === 'gone', 2500, 'nobody answered');
  assert.deepEqual(p.statuses, ['connecting', 'gone']);
  p.handle.close();
});

test('a wrong room hears nothing', async () => {
  timing({ answer: 1000 });
  const c1 = code(), c2 = code();
  const h1 = makeHost(c1), h2 = makeHost(c2);
  h1.handle.publish(state(1));
  const p1 = makePhone(c1, 'room-1');
  const p2 = makePhone(c2, 'room-2');
  await until(() => p1.tag() === 1, 3000, 'p1 in room 1');
  p1.handle.pledge('A');
  p2.handle.pledge('B');
  await until(() => h1.pledges.length === 1 && h2.pledges.length === 1, 3000, 'each host gets its own');
  assert.deepEqual(h1.pledges, [['room-1', 'A']]);
  assert.deepEqual(h2.pledges, [['room-2', 'B']]);
  await until(() => p2.last() === 'gone', 2500, 'room 2 has no state');
  assert.equal(p2.states.length, 0, 'room 2 never saw room 1');
  assert.equal(h2.count(), 1);
  assert.equal(h1.count(), 1);
  [p1, p2, h1, h2].forEach((x) => x.handle.close());
});

test('garbage is ignored', async () => {
  timing();
  const c = code();
  const h = makeHost(c);
  h.handle.publish(state(1));
  const p = makePhone(c, 'clean');
  await until(() => p.tag() === 1 && h.count() === 1, 3000, 'joined and counted');
  const peopleBefore = h.people.length;

  // 손님 쪽으로 온 것처럼 꾸민 엉터리 글
  const bad = [
    ['pledge', { v: 123, s: 'A', q: 1 }], ['pledge', { v: 'x', s: 'A' }], ['pledge', { v: 'x'.repeat(65), s: 'A', q: 1 }],
    ['pledge', { v: 'ok', s: 'A', q: -1 }], ['pledge', { v: 'ok', s: 'A', q: 1.5 }], ['pledge', { v: 'ok', s: '<script>', q: 1 }],
    ['pledge', { v: 'ok', s: 'A', q: 1, name: '홍길동' }], ['pledge', { v: '__proto__', s: 'A', q: 1 }], ['pledge', { v: 'ok', s: ['A'], q: 1 }],
    ['state', { v: 'ok', s: 'A', q: 1 }], ['nonsense', { v: 'ok', s: 'A', q: 1 }], ['hello', { v: 'ok', s: { x: 1 }, q: 1 }],
    ['pledge', { v: 'ok', s: 'A', q: 1e16 }], ['pledge', { v: 'ok', s: 'A', q: null }]
  ];
  for (const [event, payload] of bad) {
    assert.equal(await restPost({ messages: [{ topic: c + '-up', event, payload, private: false }] }), 202);
  }
  assert.equal(await restPost('{not json'), 400);
  assert.equal(await restPost({ messages: [{ topic: c + '-up', event: 'pledge', payload: 'A' }] }), 422);
  assert.equal(await restPost({ messages: [{ topic: c + '-up', event: 'pledge', payload: { v: 'k', s: 'A', q: 1 } }] }, { apikey: 'wrong' }), 401);

  // 상태 쪽으로 온 엉터리 글 (가게가 아닌 누군가가 보낸 것)
  const spy = await rawListen(c + '-down');
  const goodH = 'abcdefghijkm';
  const badStates = [
    { h: 'short', n: 1, s: { v: 1 } }, { h: goodH, n: '2', s: { v: 1 } }, { h: goodH, n: 0, s: { v: 1 } },
    { h: goodH, n: 1, s: [1, 2] }, { h: goodH, n: 1, s: 'text' }, { h: goodH, n: 1, s: null },
    { h: goodH, n: 1, s: { v: 1 }, extra: true }, { h: goodH, n: 1, s: { big: 'x'.repeat(40000) } }
  ];
  badStates.forEach((x) => spy.push('state', x));
  spy.push('pledge', { v: 'ok', s: 'A', q: 1 });
  spy.push('bye', { h: goodH });
  spy.push('bye', 'now');
  spy.text('not json at all');
  spy.text(JSON.stringify([null, null, 'realtime:' + c + '-down', 'broadcast', { type: 'broadcast', event: 'state', payload: 3 }]));

  // 가게가 보내려는 엉터리 상태
  const circular = {}; circular.self = circular;
  [null, undefined, 'x', 5, [1], circular, { big: 'y'.repeat(40000) }].forEach((x) => h.handle.publish(x));

  await sleep(1500);
  assert.deepEqual(h.pledges, [], 'no promise from garbage');
  assert.equal(h.people.length, peopleBefore, 'garbage does not count as people');
  assert.equal(p.states.length, 1, 'no state from garbage');
  assert.equal(p.last(), 'open', 'a fake bye from another host id is ignored');
  assert.ok(spy.got.every((m) => m.event !== 'broadcast' || m.payload.payload.s.tag === 1), 'the host published nothing broken');
  spy.close(); p.handle.close(); h.handle.close();
});

test('real alley states pass, broken ones are dropped (with js/alley.js)', { skip: !fs.existsSync(path.join(ROOT, 'js', 'alley.js')) }, async () => {
  timing();
  require(path.join(ROOT, 'js', 'alley.js'));
  const alley = A.alley;
  const c = code();
  const h = makeHost(c);
  let s = alley.create();
  h.handle.publish(alley.pack(s));
  const p = makePhone(c, 'alley-phone');
  await until(() => p.states.length === 1, 3000, 'real state arrives');
  assert.ok(alley.unpack(p.states[0]), 'what arrives can be unpacked');
  const broken = Object.assign({}, alley.pack(s), { v: 99 });
  h.handle.publish(broken);
  await sleep(1200);
  assert.equal(p.states.length, 1, 'a state that unpack refuses is ignored');
  s = alley.setPhase(s, 'pledge');
  h.handle.publish(alley.pack(s));
  await until(() => p.states.length === 2, 3000, 'next real state arrives');
  assert.equal(alley.unpack(p.states[1]).phase, 'pledge');
  p.handle.close(); h.handle.close();
  delete A.alley;
});

test('close leaves no timers behind', async () => {
  timing();
  const c = code();
  const h = makeHost(c);
  h.handle.publish(state(1));
  const p = makePhone(c, 'last');
  await until(() => p.tag() === 1, 3000, 'joined');
  p.handle.pledge('A');
  await sleep(300);
  p.handle.close(); h.handle.close();
  p.handle.close(); h.handle.close();
  await sleep(100);
  const timers = process.getActiveResourcesInfo().filter((r) => r === 'Timeout');
  assert.deepEqual(timers, [], 'no timers left after close');
});

test('evening number: the host takes only promises of its own evening; align sends nothing; a new host gets a hello', async () => {
  timing({ life: 5000, recount: 200 });
  const c = code();
  const h = makeHost(c);
  h.handle.publish(state(1, { ev: 7 }));
  const p = makePhone(c, 'v-eve');
  await until(() => p.tag() === 1, 3000, 'joined');
  p.handle.pledge('A', 6);
  await sleep(500);
  assert.deepEqual(h.pledges, [], 'a promise of another evening is not passed on');
  p.handle.pledge('A', 7);
  await until(() => h.pledges.length === 1, 2000, 'promise of this evening');
  assert.deepEqual(h.pledges[0], ['v-eve', 'A']);
  // 새 저녁: 휴대폰은 보내지 않고 맞추기만 한다
  h.handle.publish(state(2, { ev: 8 }));
  await until(() => p.tag() === 2, 2000, 'new evening');
  const before = server.stats().rest;
  p.handle.align(null, 8);
  await sleep(400);
  assert.equal(server.stats().rest, before, 'align sends nothing');
  assert.equal(h.pledges.length, 1);
  // 가게 화면이 새로 열리면(새 호스트) 휴대폰이 인사해서 다시 세어진다
  h.handle.close();
  const h2 = makeHost(c);
  h2.handle.publish(state(3, { ev: 8 }));
  await until(() => p.tag() === 3, 3000, 'state of the new host');
  await until(() => h2.count() === 1, 2000, 'counted by the new host');
  assert.deepEqual(h2.pledges, [], 'the aligned (empty) promise is not sent again');
  p.handle.close(); h2.handle.close();
});
test('two hosts of one room (a duplicated tab): phones follow the newer one and do not keep saying hello', async () => {
  timing({ life: 5000, recount: 100 });
  const c = code();
  const h1 = makeHost(c);
  h1.handle.publish(state(1));
  const p = makePhone(c, 'v-two');
  await until(() => p.tag() === 1, 3000, 'joined the first');
  const h2 = makeHost(c);
  h2.handle.publish(state(2));
  await until(() => p.tag() === 2, 3000, 'follows the newer one');
  await sleep(900);
  const before = server.stats().rest;
  for (let i = 0; i < 4; i += 1) { h1.handle.publish(state(10 + i)); await sleep(500); }
  assert.equal(p.tag(), 2, 'the older one is not heard');
  assert.ok(server.stats().rest - before <= 1, 'no storm of hellos');
  // 새 것이 떠나면 먼저 것을 다시 듣는다
  h2.handle.close();
  await until(() => p.last() === 'gone', 2000, 'the newer one left');
  h1.handle.publish(state(20));
  await until(() => p.tag() === 20 && p.last() === 'open', 3000, 'back to the older one');
  p.handle.close(); h1.handle.close();
});
