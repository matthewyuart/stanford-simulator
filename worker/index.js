// Cloudflare Worker for the public site. Static files (dist/) are served by Cloudflare directly and never reach this
// code; only /api/* does (wrangler.jsonc run_worker_first). Each room is one Durable Object holding the live players.
//
// Wire format (little-endian). Text frames are JSON, binary frames are positions. src/net.js has the other half.
//   client -> room  binary, 16 bytes: u8 1 | u8 flags | u16 yaw | f32 x | f32 y | f32 z
//                   text: {"t":"name","name":"..."}     "ping" (answered without waking the room)
//   room -> client  binary: u8 2 | u8 0 | u16 count | count * (u16 id | u16 yaw | u8 flags | f32 x | f32 y | f32 z)
//                   text: {"t":"welcome","id","players":[{id,name}]} {"t":"join","id","name"} {"t":"leave","id"} {"t":"name","id","name"}
//                   {"t":"full"} then close code 4001
//
// Cost shape: a lone player's connection hibernates (no duration billed), the tick runs only with 2+ players, and a
// tick sends only the players who moved. Incoming messages bill at 20:1 and outgoing ones are free, so the room
// batches: N players cost N incoming messages per tick, whatever N is.
import { DurableObject } from 'cloudflare:workers';

const MAX_PLAYERS = 32, TICK_MS = 100, MAX_MSGS_PER_SEC = 40, STRIKES_TO_KICK = 200;
const STATE_BYTES = 16, ENTRY_BYTES = 17, BOUND = 3000; // the map is +-2400 m
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const cleanName = (s, id) => String(s ?? '').replace(/[\p{C}<>&"]/gu, '').trim().slice(0, 24) || `Student ${id}`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/mp/status') return json({ ok: true }); // costs no Durable Object request
    if (url.pathname !== '/api/mp/ws') return json({ error: 'not found' }, 404);
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'websocket only' }, 426);
    // browsers always send Origin: only this site's own pages (and any listed in ALLOWED_ORIGINS) may connect
    const origin = request.headers.get('origin'), allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
    if (origin && new URL(origin).host !== url.host && !allowed.includes(origin)) return json({ error: 'forbidden origin' }, 403);
    const room = /^[a-z0-9-]{1,32}$/.test(url.searchParams.get('room') ?? '') ? url.searchParams.get('room') : 'campus';
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = new Map(); // ws -> { id, name, state (a DataView of the last position) | null, dirty, window, count, strikes }
    this.timer = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // keepalive that doesn't wake the room
    for (const ws of ctx.getWebSockets()) { // back from hibernation: sockets survive, memory doesn't. Positions get resent on the next move.
      const a = ws.deserializeAttachment();
      if (a) this.players.set(ws, this.record(a.id, a.name));
    }
  }

  record(id, name) { return { id, name, state: null, dirty: false, window: 0, count: 0, strikes: 0 }; }

  async fetch(request) {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (this.players.size >= MAX_PLAYERS) { server.send(JSON.stringify({ t: 'full' })); server.close(4001, 'room full'); return new Response(null, { status: 101, webSocket: client }); }
    const used = new Set([...this.players.values()].map(p => p.id));
    let id = 1; while (used.has(id)) id++;
    const name = cleanName(new URL(request.url).searchParams.get('name'), id);
    server.serializeAttachment({ id, name });
    const roster = [...this.players.values()].map(p => ({ id: p.id, name: p.name }));
    this.players.set(server, this.record(id, name));
    server.send(JSON.stringify({ t: 'welcome', id, players: roster }));
    this.broadcast(JSON.stringify({ t: 'join', id, name }), server);
    for (const p of this.players.values()) if (p.state) p.dirty = true; // the newcomer needs everyone's position
    this.schedule();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, msg) {
    const p = this.players.get(ws); if (!p) return;
    const now = Date.now(); // flood guard: over budget is dropped, and a client that keeps it up is disconnected
    if (now - p.window >= 1000) { p.window = now; p.count = 0; }
    if (++p.count > MAX_MSGS_PER_SEC) { if (++p.strikes > STRIKES_TO_KICK) ws.close(1008, 'too many messages'); return; }
    if (typeof msg === 'string') {
      if (msg.length > 200) return;
      let m; try { m = JSON.parse(msg); } catch { return; }
      if (m?.t === 'name') {
        p.name = cleanName(m.name, p.id);
        ws.serializeAttachment({ id: p.id, name: p.name });
        this.broadcast(JSON.stringify({ t: 'name', id: p.id, name: p.name }));
      }
      return;
    }
    if (msg.byteLength !== STATE_BYTES) return;
    const d = new DataView(msg);
    if (d.getUint8(0) !== 1) return;
    const x = d.getFloat32(4, true), y = d.getFloat32(8, true), z = d.getFloat32(12, true);
    if (!(Math.abs(x) <= BOUND && Math.abs(z) <= BOUND && y > -200 && y < 2000)) return; // also rejects NaN
    p.state = d; p.dirty = true;
    this.schedule(); // the timer doesn't survive hibernation
  }

  async webSocketClose(ws, code, reason) { this.drop(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch {} }
  async webSocketError(ws) { this.drop(ws); }

  drop(ws) {
    const p = this.players.get(ws); if (!p) return;
    this.players.delete(ws);
    this.broadcast(JSON.stringify({ t: 'leave', id: p.id }));
    this.schedule();
  }

  broadcast(data, except = null) {
    for (const ws of this.players.keys()) if (ws !== except) { try { ws.send(data); } catch {} }
  }

  schedule() { // the tick keeps the room awake, so it only runs while there is somebody to tell
    if (this.players.size >= 2 && !this.timer) this.timer = setInterval(() => this.tick(), TICK_MS);
    else if (this.players.size < 2 && this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  tick() {
    const moved = [...this.players.values()].filter(p => p.dirty && p.state);
    if (!moved.length) return;
    const buf = new ArrayBuffer(4 + moved.length * ENTRY_BYTES), d = new DataView(buf);
    d.setUint8(0, 2); d.setUint16(2, moved.length, true);
    moved.forEach((p, i) => {
      const o = 4 + i * ENTRY_BYTES, s = p.state;
      d.setUint16(o, p.id, true); d.setUint16(o + 2, s.getUint16(2, true), true); d.setUint8(o + 4, s.getUint8(1));
      d.setFloat32(o + 5, s.getFloat32(4, true), true); d.setFloat32(o + 9, s.getFloat32(8, true), true); d.setFloat32(o + 13, s.getFloat32(12, true), true);
      p.dirty = false;
    });
    this.broadcast(buf);
  }
}
