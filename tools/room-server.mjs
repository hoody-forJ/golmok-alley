// 시험용 작은 Realtime 서버. 계정 없이 방 기능을 시험하려고 Supabase Realtime의 브로드캐스트 부분만 같은 방식으로 말한다.
// 패키지 없이 node만 쓴다. 웹소켓 손잡기와 프레임도 직접 처리한다.
//   node tools/room-server.mjs [port] [--lan] [--key 키] [--drop-every ms] [--no-app] [--real-config]
//   port 기본 8787, 주소 기본 127.0.0.1, --lan 이면 모든 주소에서 듣는다.
//   웹소켓:  ws://<주소>/realtime/v1/websocket?apikey=...&vsn=1.0.0   (vsn 2.0.0의 배열 글도 받는다)
//   HTTP:    POST /realtime/v1/api/broadcast   {messages:[{topic, event, payload, private}]}
//   앱:      그 밖의 GET은 앱 폴더의 파일을 내준다. js/room-config.js는 이 서버 주소를 넣어 내준다.
//   시험용:  GET /_room/stats (센 수), POST /_room/drop (연결을 모두 갑자기 끊는다)
// 무료 요금제의 한도(동시 연결 200, 초당 메시지 100, 초당 입장 100, 연결당 채널 100, 브로드캐스트 256 KB)를 똑같이 지킨다.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 1024 * 1024;

export const FREE_LIMITS = Object.freeze({
  connections: 200, eventsPerSecond: 100, joinsPerSecond: 100, channelsPerConnection: 100, payloadBytes: 256 * 1024
});

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Max-Age': '600'
};

const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);

// 서버를 띄운다. opts: { port=0, host='127.0.0.1', key=null(아무 키나), app=앱 폴더|false, realConfig=false,
//   limits={...FREE_LIMITS}, idle=60000(Phoenix heartbeat 제한), dropEvery=0 }
export function startServer(opts = {}) {
  const limits = Object.assign({}, FREE_LIMITS, opts.limits || {});
  const key = opts.key || null;
  const appDir = opts.app === false ? null : path.resolve(opts.app || path.join(HERE, '..'));
  const idle = opts.idle || 60000;
  const clients = new Set();
  const topics = new Map();          // 'realtime:x' -> Set(client)
  const perSecond = new Map();       // 초 -> { events, joins, rest, connections }
  let tenantTicks = [], tenantNow = 0, tenantTickStart = Date.now();
  let joinWindow = { at: 0, n: 0 };
  let nextId = 1;
  const totals = { connections: 0, peakConnections: 0, joins: 0, events: 0, delivered: 0, rest: 0, dropped: 0, rejected: 0, kicked: 0 };

  function bucket() {
    const s = Math.floor(Date.now() / 1000);
    let b = perSecond.get(s);
    if (!b) {
      b = { events: 0, joins: 0, rest: 0 };
      perSecond.set(s, b);
      if (perSecond.size > 600) perSecond.delete(perSecond.keys().next().value);
    }
    return b;
  }
  // Realtime처럼 보낸 글과 받은 글을 모두 한 건씩 센다
  function countEvents(n) {
    bucket().events += n;
    totals.events += n;
    tenantNow += n;
  }

  // ---------- 웹소켓 프레임 ----------
  function frame(opcode, data) {
    const body = Buffer.isBuffer(data) ? data : Buffer.from(data || '');
    const len = body.length;
    let head;
    if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
    else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    head[0] = 0x80 | opcode;
    return Buffer.concat([head, body]);
  }

  function sendRaw(c, opcode, data) {
    if (c.closed || c.socket.destroyed) return;
    try { c.socket.write(frame(opcode, data)); } catch { /* 끊긴 소켓 */ }
  }

  function closeClient(c, code = 1000, reason = '') {
    if (c.closed) return;
    const body = Buffer.alloc(2 + Buffer.byteLength(reason));
    body.writeUInt16BE(code, 0);
    body.write(reason, 2);
    sendRaw(c, 0x8, body);
    c.closed = true;
    forget(c);
    setTimeout(() => c.socket.destroy(), 50).unref();
  }

  function forget(c) {
    if (!clients.delete(c)) return;
    c.channels.forEach((_, topic) => leaveTopic(c, topic));
  }

  function leaveTopic(c, topic) {
    c.channels.delete(topic);
    const set = topics.get(topic);
    if (set) { set.delete(c); if (!set.size) topics.delete(topic); }
  }

  // 글 한 건을 이 연결의 버전 모양으로 보낸다
  function send(c, msg) {
    const text = c.vsn === '2.0.0'
      ? JSON.stringify([msg.join_ref ?? null, msg.ref ?? null, msg.topic, msg.event, msg.payload])
      : JSON.stringify({ topic: msg.topic, event: msg.event, payload: msg.payload, ref: msg.ref ?? null, join_ref: msg.join_ref ?? null });
    sendRaw(c, 0x1, text);
  }

  function reply(c, msg, status, response = {}) {
    send(c, { topic: msg.topic, event: 'phx_reply', payload: { status, response }, ref: msg.ref, join_ref: msg.join_ref });
  }

  function onData(c, chunk) {
    c.buf = c.buf.length ? Buffer.concat([c.buf, chunk]) : chunk;
    while (!c.closed) {
      const b = c.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0, opcode = b[0] & 0x0f, masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) {
        if (b.length < 10) return;
        const big = b.readBigUInt64BE(2);
        if (big > BigInt(MAX_FRAME)) { closeClient(c, 1009, 'too big'); return; }
        len = Number(big); off = 10;
      }
      if (!masked) { closeClient(c, 1002, 'unmasked'); return; }
      if (len > MAX_FRAME) { closeClient(c, 1009, 'too big'); return; }
      if (b.length < off + 4 + len) return;
      const mask = b.subarray(off, off + 4);
      const data = Buffer.from(b.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      c.buf = b.subarray(off + 4 + len);
      c.seen = Date.now();
      if (opcode === 0x8) { closeClient(c, 1000); return; }
      if (opcode === 0x9) { sendRaw(c, 0xA, data); continue; }
      if (opcode === 0xA) continue;
      if (opcode === 0x0 || opcode === 0x1 || opcode === 0x2) {
        if (opcode !== 0x0) { c.frag = []; c.fragOp = opcode; }
        c.frag.push(data);
        if (c.frag.reduce((n, d) => n + d.length, 0) > MAX_FRAME) { closeClient(c, 1009, 'too big'); return; }
        if (fin) {
          const whole = Buffer.concat(c.frag);
          const op = c.fragOp;
          c.frag = [];
          if (op === 0x1) onText(c, whole.toString('utf8'));
        }
        continue;
      }
      closeClient(c, 1002, 'bad opcode');
      return;
    }
  }

  function onText(c, text) {
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (Array.isArray(m)) m = { join_ref: m[0], ref: m[1], topic: m[2], event: m[3], payload: m[4] };
    if (!isObj(m) || typeof m.topic !== 'string' || typeof m.event !== 'string' || !isObj(m.payload)) return;
    handle(c, m);
  }

  // ---------- Phoenix 채널 ----------
  function handle(c, m) {
    if (m.topic === 'phoenix') {
      if (m.event === 'heartbeat') reply(c, m, 'ok', {});
      return;
    }
    if (m.event === 'phx_join') return onJoin(c, m);
    const ch = c.channels.get(m.topic);
    if (!ch) { reply(c, m, 'error', { reason: 'unmatched topic' }); return; }
    if (m.event === 'phx_leave') {
      leaveTopic(c, m.topic);
      reply(c, m, 'ok', {});
      send(c, { topic: m.topic, event: 'phx_close', payload: {}, ref: ch.joinRef, join_ref: ch.joinRef });
      return;
    }
    if (m.event === 'access_token') return;
    if (m.event === 'broadcast') {
      const p = m.payload;
      if (p.type !== 'broadcast' || typeof p.event !== 'string') return;
      if (Buffer.byteLength(JSON.stringify(p.payload ?? null)) > limits.payloadBytes) {
        reply(c, m, 'error', { reason: 'payload_size_exceeded' });
        return;
      }
      countEvents(1);
      deliver(m.topic, p.event, p.payload, ch.self ? null : c);
      if (ch.ack) reply(c, m, 'ok', {});
    }
  }

  function onJoin(c, m) {
    const fail = (reason) => { totals.rejected++; reply(c, m, 'error', { reason }); };
    if (!m.topic.startsWith('realtime:') || m.topic.length <= 9) return fail('unmatched topic');
    const cfg = isObj(m.payload.config) ? m.payload.config : {};
    const t = Date.now();
    if (t - joinWindow.at >= 1000) joinWindow = { at: t, n: 0 };
    if (joinWindow.n >= limits.joinsPerSecond) return fail('ClientJoinRateLimitReached: Too many joins per second');
    if (!c.channels.has(m.topic) && c.channels.size >= limits.channelsPerConnection) return fail('ChannelRateLimitReached: Too many channels');
    if (cfg.private === true) return fail('Unauthorized: this test server has no private channels');
    joinWindow.n++;
    const old = c.channels.get(m.topic);
    if (old) send(c, { topic: m.topic, event: 'phx_close', payload: {}, ref: old.joinRef, join_ref: old.joinRef });
    const b = isObj(cfg.broadcast) ? cfg.broadcast : {};
    const joinRef = m.join_ref ?? m.ref;
    c.channels.set(m.topic, { joinRef, self: b.self === true, ack: b.ack === true });
    if (!topics.has(m.topic)) topics.set(m.topic, new Set());
    topics.get(m.topic).add(c);
    totals.joins++;
    bucket().joins++;
    reply(c, Object.assign({}, m, { join_ref: joinRef }), 'ok', { postgres_changes: [] });
  }

  // 받은 쪽마다 한 건씩 센다
  function deliver(topic, event, payload, except) {
    const set = topics.get(topic);
    if (!set) return 0;
    const msg = { topic, event: 'broadcast', payload: { event, meta: { id: crypto.randomUUID() }, payload, type: 'broadcast' }, ref: null, join_ref: null };
    let n = 0;
    set.forEach((c) => { if (c !== except && !c.closed) { send(c, msg); n++; } });
    countEvents(n);
    totals.delivered += n;
    return n;
  }

  // ---------- HTTP ----------
  function readBody(req, max) {
    return new Promise((resolve) => {
      const parts = [];
      let size = 0, over = false;
      req.on('data', (d) => { size += d.length; if (size > max) over = true; else parts.push(d); });
      req.on('end', () => resolve(over ? null : Buffer.concat(parts).toString('utf8')));
      req.on('error', () => resolve(null));
    });
  }

  function answer(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
    res.writeHead(status, Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-store' }, CORS, extra));
    res.end(body);
  }

  async function onRestBroadcast(req, res) {
    const url = new URL(req.url, 'http://x');
    const given = req.headers.apikey || url.searchParams.get('apikey');
    if (!given || (key && given !== key)) return answer(res, 401, JSON.stringify({ message: 'Invalid API key' }));
    const text = await readBody(req, 1024 * 1024);
    if (text === null) return answer(res, 413, JSON.stringify({ message: 'Payload too large' }));
    let body;
    try { body = JSON.parse(text); } catch { return answer(res, 400, JSON.stringify({ message: 'Invalid JSON' })); }
    if (!isObj(body) || !Array.isArray(body.messages) || body.messages.length === 0) {
      return answer(res, 422, JSON.stringify({ message: 'messages missing' }));
    }
    for (const msg of body.messages) {
      if (!isObj(msg) || typeof msg.topic !== 'string' || !msg.topic || typeof msg.event !== 'string' || !isObj(msg.payload)) {
        return answer(res, 422, JSON.stringify({ message: 'bad message' }));
      }
      if (msg.private === true) return answer(res, 401, JSON.stringify({ message: 'no private channels here' }));
      if (Buffer.byteLength(JSON.stringify(msg.payload)) > limits.payloadBytes) return answer(res, 413, JSON.stringify({ message: 'payload_size_exceeded' }));
    }
    totals.rest++;
    bucket().rest++;
    for (const msg of body.messages) {
      countEvents(1);
      deliver('realtime:' + msg.topic, msg.event, msg.payload, null);
    }
    answer(res, 202, '');
  }

  function stats() {
    const seconds = [...perSecond.entries()].map(([s, b]) => Object.assign({ s }, b));
    const subscribers = {};
    topics.forEach((set, topic) => { subscribers[topic] = set.size; });
    return Object.assign({ connections: clients.size, seconds, subscribers }, totals);
  }

  function serveApp(req, res) {
    if (!appDir || (req.method !== 'GET' && req.method !== 'HEAD')) return answer(res, 404, 'not found', 'text/plain; charset=utf-8');
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return answer(res, 400, 'bad path', 'text/plain; charset=utf-8'); }
    if (rel.endsWith('/')) rel += 'index.html';
    if (rel === '/js/room-config.js' && !opts.realConfig) {
      const origin = 'http://' + (req.headers.host || '127.0.0.1');
      const body = '// 시험 서버가 만든 설정이다. 실제 파일은 js/room-config.js에 있다.\n' +
        '(function (A) {\n  A.roomConfig = ' + JSON.stringify({ url: origin, key: key || 'local-test-key' }) + ';\n' +
        "  if (typeof module !== 'undefined') module.exports = A.roomConfig;\n})(globalThis.Alley = globalThis.Alley || {});\n";
      return answer(res, 200, body, TYPES['.js']);
    }
    const file = path.resolve(appDir, '.' + rel);
    if (!file.startsWith(appDir + path.sep) || /[\\/]\.(git|env)/.test(file.slice(appDir.length))) return answer(res, 403, 'forbidden', 'text/plain; charset=utf-8');
    fs.readFile(file, (err, data) => {
      if (err) return answer(res, 404, 'not found', 'text/plain; charset=utf-8');
      answer(res, 200, req.method === 'HEAD' ? '' : data, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
    });
  }

  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (req.method === 'OPTIONS') return answer(res, 204, '');
    if (req.method === 'POST' && (p === '/realtime/v1/api/broadcast' || p === '/api/broadcast')) return void onRestBroadcast(req, res);
    if (req.method === 'GET' && p === '/_room/stats') return answer(res, 200, JSON.stringify(stats()));
    if (req.method === 'POST' && p === '/_room/drop') { const n = drop(); return answer(res, 200, JSON.stringify({ dropped: n })); }
    serveApp(req, res);
  });

  function refuse(socket, status, text) {
    try { socket.end('HTTP/1.1 ' + status + ' ' + text + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); } catch { /* 끊긴 소켓 */ }
  }

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/realtime/v1/websocket' && url.pathname !== '/socket/websocket') return refuse(socket, 404, 'Not Found');
    const given = url.searchParams.get('apikey') || req.headers.apikey;
    if (!given || (key && given !== key)) return refuse(socket, 403, 'Forbidden');
    const vsn = url.searchParams.get('vsn') || '1.0.0';
    if (vsn !== '1.0.0' && vsn !== '2.0.0') return refuse(socket, 400, 'Bad Request');
    const wsKey = req.headers['sec-websocket-key'];
    if (!wsKey || String(req.headers.upgrade).toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13') return refuse(socket, 400, 'Bad Request');
    if (clients.size >= limits.connections) { totals.rejected++; return refuse(socket, 429, 'Too Many Requests'); }
    const accept = crypto.createHash('sha1').update(wsKey + WS_GUID).digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    socket.setNoDelay(true);
    const c = { id: nextId++, socket, vsn, buf: Buffer.alloc(0), frag: [], fragOp: 0, channels: new Map(), seen: Date.now(), closed: false };
    clients.add(c);
    totals.connections++;
    totals.peakConnections = Math.max(totals.peakConnections, clients.size);
    socket.on('data', (d) => onData(c, d));
    socket.on('close', () => { c.closed = true; forget(c); });
    socket.on('error', () => { c.closed = true; forget(c); });
    if (head && head.length) onData(c, head);
  });

  // 연결을 갑자기 끊는다 (망이 끊긴 것처럼 close 프레임 없이). filter(c) 또는 {topic}으로 고른다
  function drop(filter) {
    const pick = typeof filter === 'function' ? filter
      : isObj(filter) && filter.topic ? (c) => c.channels.has('realtime:' + filter.topic) || c.channels.has(filter.topic)
      : () => true;
    let n = 0;
    [...clients].forEach((c) => {
      if (!pick({ id: c.id, topics: [...c.channels.keys()], channels: c.channels })) return;
      c.closed = true;
      forget(c);
      c.socket.destroy();
      n++;
    });
    totals.dropped += n;
    return n;
  }

  // Phoenix처럼 소식 없는 연결을 닫고, Realtime처럼 5초 단위 12칸 평균이 한도를 넘으면 모두 끊는다
  const ticker = setInterval(() => {
    const t = Date.now();
    clients.forEach((c) => { if (t - c.seen > idle) closeClient(c, 1000, 'heartbeat timeout'); });
    if (t - tenantTickStart >= 5000) {
      tenantTicks.push(tenantNow);
      if (tenantTicks.length > 12) tenantTicks.shift();
      tenantNow = 0;
      tenantTickStart = t;
      const avg = tenantTicks.reduce((a, b) => a + b, 0) / tenantTicks.length / 5;
      if (avg >= limits.eventsPerSecond) {
        totals.kicked += clients.size;
        [...clients].forEach((c) => closeClient(c, 1000, 'tenant_events'));
      }
    }
  }, 1000);
  ticker.unref();

  let dropTimer = null;
  if (opts.dropEvery > 0) { dropTimer = setInterval(() => drop(), opts.dropEvery); dropTimer.unref(); }

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port || 0, opts.host || '127.0.0.1', () => {
      const port = server.address().port;
      const host = opts.host || '127.0.0.1';
      resolve({
        port, host,
        url: 'http://' + (host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host) + ':' + port,
        stats, drop,
        close() {
          clearInterval(ticker);
          if (dropTimer) clearInterval(dropTimer);
          [...clients].forEach((c) => { c.closed = true; forget(c); c.socket.destroy(); });
          return new Promise((r) => { server.close(() => r()); server.closeAllConnections(); });
        }
      });
    });
  });
}

// ---------- 명령줄 ----------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const portArg = args.find((a, i) => /^\d+$/.test(a) && !['--key', '--drop-every'].includes(args[i - 1]));
  const lan = args.includes('--lan');
  startServer({
    port: portArg ? Number(portArg) : 8787,
    host: lan ? '0.0.0.0' : '127.0.0.1',
    key: opt('--key') || null,
    dropEvery: Number(opt('--drop-every')) || 0,
    app: args.includes('--no-app') ? false : undefined,
    realConfig: args.includes('--real-config')
  }).then((s) => {
    const lines = ['room server: ' + s.url + '  (websocket ' + s.url.replace('http', 'ws') + '/realtime/v1/websocket)'];
    if (lan) {
      Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal)
        .forEach((a) => lines.push('  on the network: http://' + a.address + ':' + s.port + '/'));
    }
    process.stdout.write(lines.join('\n') + '\n');
    const stop = () => s.close().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }, (err) => {
    process.stderr.write('room server could not start: ' + err.message + '\n');
    process.exit(1);
  });
}
