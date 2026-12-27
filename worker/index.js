// Cloudflare Worker for the public site. Static files (dist/) are served by Cloudflare directly and never reach this
// code; only /api/* does (wrangler.jsonc run_worker_first). Two Durable Object classes:
//   Room    one per world shard (campus, campus-2 … campus-8): the live players. Stores nothing.
//   Campus  a singleton ("main") with SQLite: one-time sign-in codes and the notes pinned to places.
//
// ---- WebSocket: /api/mp/ws?room=&name=&look=   (little-endian; text frames are JSON; src/net.js has the other half)
//   client -> room  binary, 16 bytes: u8 1 | u8 flags | u16 yaw | f32 x | f32 y | f32 z
//                   {"t":"name","name"}  {"t":"look","look"}  {"t":"say","text"}  "ping" (answered without waking the room)
//                   {"t":"g","text"} campus chat (every shard)   tag: {"t":"tagask","to","fun"} {"t":"tagyes","from"} {"t":"tagno","from"} {"t":"tagquit"}
//   room -> client  binary: u8 2 | u8 0 | u16 count | count * (u16 id | u16 yaw | u8 flags | f32 x | f32 y | f32 z)
//                     flags bit 0 = riding, bit 7 = this player left your range (forget their position)
//                   {"t":"welcome","id","v","room","players":[{id,name,look,v}]}  {"t":"join","id","name","look","v"}
//                   {"t":"leave","id"}  {"t":"name","id","name"}  {"t":"look","id","look"}  {"t":"say","id","text"}
//                   {"t":"note","note":{…}}  {"t":"unnote","id"}  {"t":"err","code":"stanford"|"slow"|"blocked"|"ip"}
//                   {"t":"full"} then close 4001; too many sockets from one address: err "ip" then close 4003
//                   {"t":"g","id","room","name","text","at"}  (welcome also carries "chat": the recent lines)
//                   tag: {"t":"tagask","from","name","fun","n"} {"t":"tagsent","to"} {"t":"tagno","id"}
//                        {"t":"tag","g":{id,fun,it,start,left,players:[{id,name}]}} (start/left: ms from now) {"t":"tagged","by","it"}
//                        {"t":"tagend","it","results":[{id,name,ms}]} (ms: time spent "it", least first)
//   Swearing is starred out (mask), slurs are refused (foul). Tags are judged here, from the positions the room already has.
//   v = signed in with a Stanford address, h = signed in with X (the handle), both read from the session cookie on the
//   upgrade. Only they can chat; campus chat lines from X sign-ins carry the @handle, not the chosen name.
//
// ---- HTTP: all JSON, no-store. POST/DELETE need a same-host Origin; POST needs content-type application/json, body <= 1 KB.
//   GET    /api/mp/status           {ok}
//   GET    /api/me                  {user: null | {email, stanford, x}, auth: email codes?, google: ?, x: ?}
//   POST   /api/auth/start          {email} -> {ok}            (mails a 6-digit code; DEV_AUTH adds dev_code)
//   POST   /api/auth/verify         {email, code} -> {user}    (sets the ss cookie)
//   POST   /api/auth/logout         -> {ok}
//   GET    /api/auth/google|x       -> 302 to Google / X (OAuth 2.0 + PKCE; keys GOOGLE_* / X_*). DEV_AUTH: ?dev=<email|handle> signs in locally
//   GET    /api/auth/<p>/callback   -> 302 to /?signin=<p> (sets the ss cookie; the provider's token is used once and dropped)
//   GET    /api/hop?mode=regular|fun {times:[{name,ms}]}  top 10 fountain hop times (cached ~10 s)
//   POST   /api/hop?mode=           {ms,name,dev} -> {times}   (no sign-in; name refused if profane: 400 {error:'name'})
//   GET    /api/notes               {notes:[{id,x,y,z,text,name,place,at}]}   (cached ~20 s)
//   POST   /api/notes               {text,x,y,z,place,name} -> {note}         (Stanford only)
//   DELETE /api/notes/<id>          -> {ok}                                   (author only)
//   POST   /api/notes/<id>/report   -> {ok}                                   (signed in; 3 reporters hide it)
//
// Cost shape: a quiet room hibernates (no duration billed): the tick runs only with 2+ players and stops after 3 s
// with nobody moving. Incoming socket messages bill at 20:1 and outgoing ones are free, so the room batches positions
// and note changes are pushed down the sockets instead of polled. No email address is stored: the session is a signed
// cookie, codes are kept as HMACs, and a note's author is an HMAC id.
import { DurableObject } from 'cloudflare:workers';

const CHAT_OFF = false; // the kill switch: true drops all chat, hands out no log, relays nothing (used Nov 2026)
const OPEN_NAMES = false; // false: no chosen names. Signed in with X: the @handle; otherwise "Student <id>" (Nov 2026: people were naming themselves after others and worse)
const OPEN_CHAT = false; // chat needs a sign-in: X or a Stanford address (open chat was flooded with hate posts and impersonation, Nov 2026)
const MAX_PLAYERS = 120, FILTER_ABOVE = 24, VIEW_IN = 300, VIEW_OUT = 330, SAY_RANGE = 150, MAX_PER_IP = 2; // per room (was 8 for dorm NAT; cut Nov 2026: one person ran a crowd of tabs to spell out a swastika)
const NEAR2 = 60 * 60, MID2 = 150 * 150; // m^2: full-rate updates inside 60 m, half out to 150 m, a quarter to the edge of view
const TICK_MS = 100, IDLE_TICKS = 30, MAX_MSGS_PER_SEC = 40, STRIKES_TO_KICK = 200, MAX_TEXT_FRAME = 400;
const STATE_BYTES = 16, ENTRY_BYTES = 17, BOUND = 3000; // the map is +-2400 m
const SHARDS = ['campus', 'campus-2', 'campus-3', 'campus-4', 'campus-5', 'campus-6', 'campus-7', 'campus-8'];
const DEFAULT_LOOK = 'mh2a1f199a1a1f', LOOK = /^[mf][ht][0-9a-f]{12}$/;
const OTP_MS = 10 * 60e3, OTP_SENDS = 3, OTP_TRIES = 5, SESSION_S = 30 * 86400;
const NOTE_TTL = 14 * 86400e3, NOTE_GAP = 30e3, NOTES_PER_USER = 20, NOTES_MAX = 400, NOTE_SPACING = 4, NOTE_BOUND = 2500, REPORTS_TO_HIDE = 3;
const NOTES_CACHE_S = 20;
const HOP_MIN = { regular: 60e3, fun: 8e3 }, HOP_MAX = 2 * 3600e3, HOP_KEEP = 500, HOP_TOP = 10, HOP_CACHE_S = 10; // the shortest route is 830 m: a bike flat out (13 m/s) needs over a minute. Times under the minimum are refused, and never listed
const GLOG = 30, G_MAX = 160; // campus chat: the last 30 lines are handed to whoever joins
const TAG_ASK_RANGE = 40, TAG_ASK_MS = 25e3, TAG_R = 2.2, TAG_DY = 2.5, TAG_MAX = 8, TAG_COUNT_MS = 5e3, TAG_MS = 180e3, TAG_IMMUNE = 3e3;

// ---- small helpers
const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (body, status = 200, extra) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });
const enc = new TextEncoder();
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
// user text: no control or markup characters, single spaces, cut by code point so no half emoji
const clean = (s, max) => [...String(s ?? '').replace(/[\p{C}<>&"]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim();
// a short list of severe slurs and "kill yourself"; matched after folding accents and common letter swaps
// (plus Nazi / Hitler / genocide talk, which live chat was full of)
const SLURS = /n+[i1]+gg+(?:er|a|ah|uh|ez|let)|\bn+[i1]+g+(?:a|ah|uh|let)|\bniglets?|\bdeport (?:all )?(?:the )?(?:blacks|jews|gays|muslims|asians|mexicans|indians|trans)\b|\bdot ?heads?\b|\bfags?\b|\bfagg?(?:ot|it)s?\b|\bhitler|\bnazi|\bneo ?nazi|\bheil\b|\bsieg\b|\bkkk\b|\b1488\b|\bwhite (?:power|pride|supremacy)\b|\bgas (?:the|all|them)\b|\bgas chambers?\b|\bin the chambers?\b|\bholocaust\b|\bgenocide\b|\bthird reich\b|\bswastikas?\b|\b(?:death|die|kill|gas|burn) (?:to )?(?:all )?(?:the )?(?:jews|blacks|gays|fags|muslims|asians|mexicans|trans)\b|\b(?:jews|blacks|gays|muslims|asians|mexicans|trans) (?:must|should) die\b|\bk[i1]kes?\b|\bch[i1]nks?\b|\bsp[i1]cs?\b|\bwetbacks?\b|\btrann(?:y|ies)\b|\bretards?\b|\bcoons?\b|\bkys\b|\bkill (?:yo)?ur ?sel(?:f|ves)\b/;
const SWAPS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const fold = s => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[013457@$!]/g, c => SWAPS[c]);
// spelled out one letter at a time ("n i g g e r", "h.i.t.l.e.r"): runs of single letters are joined and checked too
const joinLetters = f => f.replace(/\b([a-z])[^a-z\n]{1,3}(?=[a-z]\b)/g, '$1');
const foul = s => { const f = fold(s); return SLURS.test(f) || SLURS.test(joinLetters(f)); };
// everyday swearing: not blocked, starred out word by word (chat, notes, names). Whole words after folding, so "class" and
// "Scunthorpe" survive; stretched letters ("fuuuck") and compounds ("bullshit") are caught.
const PROFANE = /^(?:\w*f+u+c+k+\w*|f+c+k+\w*|f+u+k+(?:s|ing|er)?|\w*s+h+i+t+\w*|\w*b+i+t+c+h+\w*|c+u+n+t+\w*|d+i+c+k+(?:s|head|heads|hole)?|c+o+c+k+s?(?:sucker)?|p+u+s+s+(?:y|ies)|a+s+s+(?:hole|holes|hat|wipe)?|a+s+s+e+s|b+a+s+t+a+r+d+s?|s+l+u+t+s?|w+h+o+r+e+s?|m+o+t+h+e+r+f+\w*|w+a+n+k+\w*|t+w+a+t+s?|p+r+i+c+k+s?|s+t+f+u|w+t+f|d+i+l+d+o+s?|j+e+r+k+o+f+f|b+o+l+l+o+c+k+s|p+e+n+i+s+|v+a+g+i+n+a+|t+i+t+s|b+o+o+b+s?|n+u+d+e+s)$/;
const mask = s => String(s).replace(/[\p{L}\p{N}@$!]+/gu, w => PROFANE.test(fold(w)) ? w[0] + '*'.repeat([...w].length - 1) : w);
const profane = s => mask(s) !== String(s);
// no chosen name may start with @: that is how X sign-ins are shown (their name is always their handle)
const cleanName = (s, id) => { const n = clean(String(s ?? '').replace(/^[\s@＠]+/u, ''), 24); return n && !foul(n) && !profane(n) ? n : `Student ${id}`; };
// chat log (Workers Logs, wrangler.jsonc observability): every line said or refused, with the account id (u, for BANNED)
// and the hashed address. Written as it is typed (before stars), so moderation sees what was meant.
const chatLog = (kind, p, text, result) => console.log(JSON.stringify({ ev: 'chat', kind, result, room: p.room, id: p.id, name: p.name, u: p.u || null, ip: p.ip, text }));
const isLocal = url => url.hostname === 'localhost' || url.hostname === '127.0.0.1';
const devMode = (env, url) => env.DEV_AUTH === '1' && isLocal(url); // never on a public host, whatever the variables say

// ---- signing: one HMAC-SHA256 key from the SESSION_SECRET secret. No secret, no sessions (never a built-in key in production).
let keyCache = { secret: '', key: null };
async function keyOf(env, url) {
  const secret = env.SESSION_SECRET || (devMode(env, url) ? 'dev-only-not-a-secret' : '');
  if (!secret) return null;
  if (keyCache.secret !== secret) keyCache = { secret, key: await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']) };
  return keyCache.key;
}
const mac = async (key, s) => new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(s)));
async function readUser(request, key) { // the verified cookie payload { e, s, u, x }, or null
  const m = /(?:^|;\s*)ss=([\w-]{1,600})\.([\w-]{20,60})(?:;|$)/.exec(request.headers.get('cookie') ?? '');
  if (!m || !key) return null;
  try {
    if (!await crypto.subtle.verify('HMAC', key, unb64u(m[2]), enc.encode(m[1]))) return null; // constant-time
    const p = JSON.parse(new TextDecoder().decode(unb64u(m[1])));
    return typeof p?.e === 'string' && typeof p.u === 'string' && p.x > Date.now() / 1000 ? p : null;
  } catch { return null; }
}
const cookie = (url, value, maxAge) => `ss=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${url.protocol === 'http:' && isLocal(url) ? '' : '; Secure'}`;
const session = async (key, p) => { const payload = b64u(enc.encode(JSON.stringify({ ...p, x: Math.floor(Date.now() / 1000) + SESSION_S }))); return `${payload}.${b64u(await mac(key, payload))}`; };

// ---- Sign in with Google or X: OAuth 2.0 authorization code + PKCE, confidential clients. The state and verifier ride
// in a short signed cookie (SameSite=Lax: it must come back on the redirect from the provider). The session keeps only
// an HMAC id (u) and, for Google, the verified email (so a Stanford address unlocks notes), for X the handle; the
// provider's token is used once and dropped. Keys: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET, X_CLIENT_ID / X_CLIENT_SECRET.
// BANNED: comma-separated account ids (u, as logged with each chat line), X handles or emails that may not sign in.
const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const PROVIDERS = {
  google: { id: 'GOOGLE_CLIENT_ID', secret: 'GOOGLE_CLIENT_SECRET', authorize: 'https://accounts.google.com/o/oauth2/v2/auth', scope: 'openid email',
    token: 'https://oauth2.googleapis.com/token', extra: { prompt: 'select_account' },
    who: async tok => { // the id_token comes straight from Google's token endpoint over TLS, so its claims can be read as they are
      let c; try { c = JSON.parse(new TextDecoder().decode(unb64u(String(tok.id_token).split('.')[1]))); } catch { return null; }
      const email = parseEmail(c?.email);
      return c?.email_verified === true && email && typeof c.sub === 'string' ? { id: 'g:' + c.sub, email } : null;
    } },
  x: { id: 'X_CLIENT_ID', secret: 'X_CLIENT_SECRET', authorize: 'https://x.com/i/oauth2/authorize', scope: 'users.read tweet.read',
    token: 'https://api.x.com/2/oauth2/token', basic: true,
    who: async tok => { // one paid X API call per sign-in
      const me = await fetch('https://api.x.com/2/users/me', { headers: { authorization: `Bearer ${tok.access_token}` } }).then(r => r.ok ? r.json() : null).catch(() => null);
      const id = String(me?.data?.id ?? ''), handle = String(me?.data?.username ?? '');
      return /^\d{1,25}$/.test(id) && HANDLE.test(handle) ? { id: 'x:' + id, handle } : null;
    } },
};
const ready = (env, prov) => !!(env[PROVIDERS[prov].id] && env[PROVIDERS[prov].secret]);
const oCookie = (url, prov, value, maxAge) => `so=${value}; HttpOnly; SameSite=Lax; Path=/api/auth/${prov}; Max-Age=${maxAge}${url.protocol === 'http:' && isLocal(url) ? '' : '; Secure'}`;
const banned = (env, ...keys) => { const list = String(env.BANNED ?? '').toLowerCase().split(',').map(v => v.trim().replace(/^@/, '')).filter(Boolean); return keys.some(k => k && list.includes(String(k).toLowerCase())); };
async function oauthSignIn(request, env, url, key, dev, prov, step) {
  const P = PROVIDERS[prov];
  const back = (to, setCookies = []) => { const h = new Headers({ location: to, 'cache-control': 'no-store' }); for (const c of setCookies) h.append('set-cookie', c); return new Response(null, { status: 302, headers: h }); };
  const fail = why => back(`/?signin=${why}`, [oCookie(url, prov, '', 0)]);
  const done = async who => {
    const u = hex(await mac(key, who.id)).slice(0, 16);
    if (banned(env, u, who.handle, who.email)) return fail('banned');
    const sess = who.handle ? { e: '@' + who.handle, s: false, h: who.handle, u } : { e: who.email, s: isStanford(who.email), u };
    console.log(JSON.stringify({ ev: 'signin', via: prov, u, h: who.handle ?? null }));
    return back(`/?signin=${prov}`, [oCookie(url, prov, '', 0), cookie(url, await session(key, sess), SESSION_S)]);
  };
  const redirect = `${url.origin}/api/auth/${prov}/callback`;
  if (step === 'start') {
    const d = url.searchParams.get('dev'); // local tests only: no provider involved
    if (dev && d) return prov === 'x' ? (HANDLE.test(d) ? done({ id: 'x:dev-' + d.toLowerCase(), handle: d }) : fail('failed')) : (parseEmail(d) ? done({ id: 'g:dev-' + d, email: parseEmail(d) }) : fail('failed'));
    if (!ready(env, prov)) return fail('off');
    const state = b64u(crypto.getRandomValues(new Uint8Array(16))), verifier = b64u(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64u(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
    const v = `${state}.${verifier}`, sig = b64u(await mac(key, `so:${prov}:${v}`));
    const q = new URLSearchParams({ response_type: 'code', client_id: env[P.id], redirect_uri: redirect, scope: P.scope, state, code_challenge: challenge, code_challenge_method: 'S256', ...(P.extra ?? {}) });
    return back(`${P.authorize}?${q}`, [oCookie(url, prov, `${v}.${sig}`, 600)]);
  }
  if (!ready(env, prov)) return fail('off');
  const m = /(?:^|;\s*)so=([\w-]{10,40})\.([\w-]{40,60})\.([\w-]{20,60})(?:;|$)/.exec(request.headers.get('cookie') ?? '');
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  if (!m || !code || state !== m[1]) return fail('failed');
  if (!await crypto.subtle.verify('HMAC', key, unb64u(m[3]), enc.encode(`so:${prov}:${m[1]}.${m[2]}`))) return fail('failed');
  const form = { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: m[2], ...(P.basic ? {} : { client_id: env[P.id], client_secret: env[P.secret] }) };
  const headers = { 'content-type': 'application/x-www-form-urlencoded', ...(P.basic ? { authorization: 'Basic ' + btoa(`${env[P.id]}:${env[P.secret]}`) } : {}) };
  const tok = await fetch(P.token, { method: 'POST', headers, body: new URLSearchParams(form) }).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!tok?.access_token) return fail('failed');
  const who = await P.who(tok);
  return who ? done(who) : fail('failed');
}

// ---- request guards
async function limited(env, binding, key) { // Workers Rate Limiting; no binding (plain local runs) means no limit
  const rl = env[binding]; if (!rl) return false;
  try { return !(await rl.limit({ key })).success; } catch { return false; }
}
function sameOrigin(request, url, env) {
  const origin = request.headers.get('origin'); if (!origin) return false;
  try { return new URL(origin).host === url.host || (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).includes(origin); } catch { return false; }
}
async function readJson(request) { // a small JSON object, or null
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return null;
  const reader = request.body?.getReader(), parts = []; let n = 0;
  while (reader) {
    const { done, value } = await reader.read(); if (done) break;
    if ((n += value.length) > 1024) { reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  if (!n) return {};
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  try { const v = JSON.parse(new TextDecoder().decode(all)); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

// ---- mail: Cloudflare Email Service binding first, then Resend. Plain text, nothing else in it.
const canMail = env => !!(env.MAIL_FROM && (env.EMAIL?.send || env.RESEND_API_KEY));
async function sendCode(env, to, code) {
  const from = env.MAIL_FROM, subject = `Your Stanford Simulator code is ${code}`, text = `Your Stanford Simulator code is ${code}. It expires in 10 minutes.`;
  if (env.EMAIL?.send) {
    const named = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(from);
    try { await env.EMAIL.send({ to, from: named?.[1] ? { email: named[2], name: named[1] } : named?.[2] ?? from, subject, text }); return true; }
    catch (e) { console.error('mail: email service failed', e?.code ?? e?.name); }
  }
  if (env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, text }) }).catch(() => null);
    if (r?.ok) return true;
    console.error('mail: resend failed', r?.status ?? 'network');
  }
  return false;
}
function newCode() { // 6 digits, every value equally likely
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= 4294000000);
  return String(a[0] % 1e6).padStart(6, '0');
}
const EMAIL = /^[a-z0-9._%+-]{1,64}@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})$/;
const parseEmail = v => { const e = typeof v === 'string' ? v.trim().toLowerCase() : ''; return e.length <= 254 && EMAIL.test(e) ? e : null; };
const isStanford = email => ['stanford.edu', 'alumni.stanford.edu'].includes(email.slice(email.indexOf('@') + 1));

// ---- notes list: this isolate remembers it, then the colo's cache, then the Campus object
let notesMemo = { at: 0, body: '' };
const notesKey = url => new Request(`${url.origin}/api/notes`);
async function notesBody(env, url, ctx) {
  const now = Date.now();
  if (now - notesMemo.at < NOTES_CACHE_S * 1000) return notesMemo.body;
  const hit = await caches.default.match(notesKey(url)).catch(() => null);
  let body = hit && await hit.text();
  if (!body) {
    body = JSON.stringify({ notes: await campus(env).noteList() });
    ctx.waitUntil(caches.default.put(notesKey(url), new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${NOTES_CACHE_S}` } })).catch(() => {}));
  }
  notesMemo = { at: now, body };
  return body;
}
// ---- fountain hop board (src/hop.js): top times per mode, remembered like the notes list
const hopMemo = {};
const hopKey = (url, mode) => new Request(`${url.origin}/api/hop?mode=${mode}`);
async function hopBody(env, url, ctx, mode) {
  const now = Date.now(), m = hopMemo[mode];
  if (m && now - m.at < HOP_CACHE_S * 1000) return m.body;
  const hit = await caches.default.match(hopKey(url, mode)).catch(() => null);
  let body = hit && await hit.text();
  if (!body) body = hopPut(url, ctx, mode, await campus(env).hopTop(mode));
  hopMemo[mode] = { at: now, body };
  return body;
}
function hopPut(url, ctx, mode, times) {
  const body = JSON.stringify({ times });
  hopMemo[mode] = { at: Date.now(), body };
  ctx.waitUntil(caches.default.put(hopKey(url, mode), new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${HOP_CACHE_S}` } })).catch(() => {}));
  return body;
}
function notesChanged(env, url, ctx, push) { // drop the caches here and tell every room, so clients need no fast polling
  notesMemo.at = 0;
  ctx.waitUntil(caches.default.delete(notesKey(url)).catch(() => {}));
  const text = JSON.stringify(push);
  ctx.waitUntil(Promise.allSettled(SHARDS.map(name => roomStub(env, name).poke(text))));
}
const campus = env => env.CAMPUS.get(env.CAMPUS.idFromName('main'));
// room instances by name. The suffix moves every room to a fresh instance (bumped when a deploy must not reach old ones:
// Nov 2026, an old instance kept relaying open chat to the new shards)
const roomStub = (env, name) => env.ROOMS.get(env.ROOMS.idFromName(name + '#5'));

export default {
  async fetch(request, env, ctx) {
    try { return await route(request, env, ctx); }
    catch (e) { console.error('api error', e?.message); return json({ error: 'server error' }, 500); }
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url), path = url.pathname, method = request.method, dev = devMode(env, url);
  const ip = (dev && url.searchParams.get('devip')) || request.headers.get('cf-connecting-ip') || 'local';
  const busy = () => json({ error: 'slow down' }, 429, { 'retry-after': '30' });

  if (path === '/api/mp/ws') {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'websocket only' }, 426);
    // browsers always send Origin: only this site's own pages (and any listed in ALLOWED_ORIGINS) may connect
    if (request.headers.get('origin') && !sameOrigin(request, url, env)) return json({ error: 'forbidden origin' }, 403);
    if (await limited(env, 'RL_WS', ip)) return busy();
    const key = await keyOf(env, url), user = await readUser(request, key);
    const asked = url.searchParams.get('room') ?? '';
    const room = SHARDS.includes(asked) || (dev && /^smoke-[a-z0-9-]{1,24}$/.test(asked)) ? asked : 'campus';
    // what the room may trust is set here; anything the client sent under these names is dropped first
    const headers = new Headers(request.headers);
    for (const h of ['cookie', 'x-ss-v', 'x-ss-h', 'x-ss-u', 'x-ss-ip', 'x-ss-room']) headers.delete(h);
    const signed = user && /^[0-9a-f]{16}$/.test(user.u) && !banned(env, user.u, user.h, user.e) ? user : null; // a ban also ends sessions already handed out
    if (signed?.s) headers.set('x-ss-v', '1');
    if (signed) headers.set('x-ss-u', signed.u);
    if (typeof signed?.h === 'string' && HANDLE.test(signed.h)) headers.set('x-ss-h', signed.h);
    headers.set('x-ss-ip', hex(key ? await mac(key, 'ip:' + ip) : await crypto.subtle.digest('SHA-256', enc.encode(ip))).slice(0, 16));
    headers.set('x-ss-room', room);
    return roomStub(env, room).fetch(new Request(request, { headers }));
  }

  const auth = path.startsWith('/api/auth/'), notes = path === '/api/notes' || path.startsWith('/api/notes/');
  const write = method !== 'GET' && method !== 'HEAD';
  if (write && !sameOrigin(request, url, env)) return json({ error: 'forbidden origin' }, 403);
  const hop = path === '/api/hop';
  if (await limited(env, auth ? 'RL_AUTH' : (notes || hop) && write ? 'RL_WRITE' : 'RL_API', ip)) return busy();

  if (path === '/api/mp/status') return json({ ok: true }); // costs no Durable Object request
  if (hop) { // no sign-in: one best time per device per mode, under a name the word filter accepts
    const mode = url.searchParams.get('mode') === 'fun' ? 'fun' : 'regular';
    if (method === 'GET') return new Response(await hopBody(env, url, ctx, mode), { headers: HEADERS });
    if (method !== 'POST') return json({ error: 'method' }, 405);
    const b = await readJson(request); if (!b) return json({ error: 'bad request' }, 400);
    const name = clean(b.name, 24), ms = Math.round(+b.ms), dev = typeof b.dev === 'string' && /^[0-9a-f]{16,64}$/.test(b.dev) ? b.dev : null;
    if (typeof b.name !== 'string' || !name || foul(name) || profane(name)) return json({ error: 'name' }, 400);
    if (!dev || !(ms >= HOP_MIN[mode] && ms <= HOP_MAX)) return json({ error: 'time' }, 400);
    const k = hex(await crypto.subtle.digest('SHA-256', enc.encode('hop:' + dev))).slice(0, 24);
    return new Response(hopPut(url, ctx, mode, await campus(env).hopAdd(mode, k, name, ms)), { headers: HEADERS });
  }
  const key = await keyOf(env, url);

  const om = /^\/api\/auth\/(google|x)(\/callback)?$/.exec(path);
  if (om) {
    if (method !== 'GET') return json({ error: 'method' }, 405);
    if (!key) return json({ error: 'auth not configured' }, 503);
    return oauthSignIn(request, env, url, key, dev, om[1], om[2] ? 'callback' : 'start');
  }

  if (path === '/api/me') {
    if (method !== 'GET') return json({ error: 'method' }, 405);
    const u = await readUser(request, key);
    return json({ user: u ? { email: u.e, stanford: !!u.s, x: typeof u.h === 'string' ? u.h : null } : null, auth: !!key && (dev || canMail(env)), google: !!key && (dev || ready(env, 'google')), x: !!key && (dev || ready(env, 'x')) });
  }

  if (auth) {
    if (method !== 'POST') return json({ error: 'method' }, 405);
    if (!key) return json({ error: 'auth not configured' }, 503);
    const body = await readJson(request); if (!body) return json({ error: 'bad request' }, 400);
    if (path === '/api/auth/logout') return json({ ok: true }, 200, { 'set-cookie': cookie(url, '', 0) });
    const email = parseEmail(body.email); if (!email) return json({ error: 'email' }, 400);
    const eh = hex(await mac(key, 'email:' + email));
    if (path === '/api/auth/start') {
      if (!dev && !canMail(env)) return json({ error: 'auth not configured' }, 503);
      const code = newCode(), ch = hex(await mac(key, `code:${eh}:${code}`));
      const fresh = await campus(env).otpStart(eh, ch); // false: this address had its 3 codes for now (the answer stays the same)
      if (dev) return json({ ok: true, dev_code: fresh ? code : null });
      if (fresh && !await sendCode(env, email, code)) return json({ error: 'mail failed' }, 503);
      return json({ ok: true });
    }
    if (path === '/api/auth/verify') {
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      if (!/^\d{6}$/.test(code) || !await campus(env).otpVerify(eh, hex(await mac(key, `code:${eh}:${code}`)))) return json({ error: 'code' }, 401);
      const stanford = isStanford(email);
      return json({ user: { email, stanford, x: null } }, 200, { 'set-cookie': cookie(url, await session(key, { e: email, s: stanford, u: eh.slice(0, 16) }), SESSION_S) });
    }
    return json({ error: 'not found' }, 404);
  }

  if (notes) {
    const m = /^\/api\/notes(?:\/([a-z0-9]{8,16})(\/report)?)?$/.exec(path);
    if (!m) return json({ error: 'not found' }, 404);
    const [, id, report] = m;
    if (!id && method === 'GET') return new Response(await notesBody(env, url, ctx), { headers: HEADERS });
    const user = await readUser(request, key);
    if (!user) return json({ error: 'sign in' }, 401);
    if (!id && method === 'POST') {
      if (!user.s) return json({ error: 'stanford' }, 403);
      const b = await readJson(request); if (!b) return json({ error: 'bad request' }, 400);
      const text = clean(b.text, 140), place = clean(b.place, 48), name = clean(b.name, 24) || 'Student';
      const x = +b.x, y = +b.y, z = +b.z;
      if (typeof b.text !== 'string' || !text || !place) return json({ error: 'text' }, 400);
      if (!(Math.abs(x) <= NOTE_BOUND && Math.abs(z) <= NOTE_BOUND && y > -200 && y < 2000)) return json({ error: 'position' }, 400);
      if (foul(text) || foul(place) || foul(name)) return json({ error: 'blocked' }, 400);
      const r = await campus(env).noteAdd({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, z: Math.round(z * 10) / 10, text: mask(text), name: profane(name) ? 'Student' : name, place: mask(place), u: user.u });
      if (r.error) return json({ error: r.error }, r.error === 'near' ? 409 : 429);
      notesChanged(env, url, ctx, { t: 'note', note: r.note });
      return json({ note: r.note });
    }
    if (id && !report && method === 'DELETE') {
      if (!await campus(env).noteDelete(id, user.u)) return json({ error: 'not found' }, 404);
      notesChanged(env, url, ctx, { t: 'unnote', id });
      return json({ ok: true });
    }
    if (id && report && method === 'POST') {
      if (!await readJson(request)) return json({ error: 'bad request' }, 400);
      const r = await campus(env).noteReport(id, user.u);
      if (!r) return json({ error: 'not found' }, 404);
      if (r.hidden) notesChanged(env, url, ctx, { t: 'unnote', id });
      return json({ ok: true });
    }
    return json({ error: 'method' }, 405);
  }
  return json({ error: 'not found' }, 404);
}

// One world shard. Everything is in memory; a socket's attachment carries what must survive hibernation.
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.players = new Map(); // ws -> record()
    this.glog = []; this.games = new Set(); this.gameN = 0; // campus chat lines; tag games (memory only, like the rest)
    this.timer = null; this.idle = 0; this.filtered = false; this.tickN = 0; this.owed = 0;
    this.scratch = new DataView(new ArrayBuffer(4 + MAX_PLAYERS * ENTRY_BYTES));
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // keepalive that doesn't wake the room
    for (const ws of ctx.getWebSockets()) { // back from hibernation: sockets survive, memory doesn't
      const a = ws.deserializeAttachment();
      if (a) this.players.set(ws, this.record(a));
    }
  }

  record(a) {
    const s = a.p;
    return { id: a.id, name: a.name, look: a.look, v: !!a.v, h: typeof a.h === 'string' ? a.h : '', u: typeof a.u === 'string' ? a.u : '', ip: a.ip, room: a.r ?? '', game: null, asks: new Map(), askAt: 0, gAt: 0, gMinAt: 0, gMinN: 0, has: !!s, x: s?.[0] ?? 0, y: s?.[1] ?? 0, z: s?.[2] ?? 0, yaw: s?.[3] ?? 0, flags: s?.[4] ?? 0,
      dirty: false, rev: 1, saved: !!s, view: new Map(), // view: who this player has been told about -> the revision of their position last sent
      window: 0, count: 0, strikes: 0, sayAt: 0, sayN: 0, minAt: 0, minN: 0 };
  }
  attach(ws, p) { p.saved = true; try { ws.serializeAttachment({ id: p.id, name: p.name, look: p.look, v: p.v, h: p.h, u: p.u, ip: p.ip, r: p.room, p: p.has ? [p.x, p.y, p.z, p.yaw, p.flags] : null }); } catch {} }

  async fetch(request) {
    const { 0: client, 1: server } = new WebSocketPair(), accept = () => new Response(null, { status: 101, webSocket: client });
    this.ctx.acceptWebSocket(server);
    if (this.players.size >= MAX_PLAYERS) { server.send(JSON.stringify({ t: 'full' })); server.close(4001, 'room full'); return accept(); }
    const ip = request.headers.get('x-ss-ip') ?? ''; let same = 0;
    for (const p of this.players.values()) if (p.ip === ip) same++;
    if (ip && same >= MAX_PER_IP) { server.send(JSON.stringify({ t: 'err', code: 'ip' })); server.close(4003, 'too many connections'); return accept(); }
    const used = new Set(); for (const p of this.players.values()) used.add(p.id);
    let id = 1; while (used.has(id)) id++;
    const q = new URL(request.url).searchParams, look = LOOK.test(q.get('look') ?? '') ? q.get('look') : DEFAULT_LOOK;
    const room = request.headers.get('x-ss-room') ?? '';
    const xh = request.headers.get('x-ss-h') ?? '';
    const p = this.record({ id, name: xh ? '@' + xh : OPEN_NAMES ? cleanName(q.get('name'), id) : `Student ${id}`, look, v: request.headers.get('x-ss-v') === '1', h: xh, u: request.headers.get('x-ss-u') ?? '', ip, r: room, p: null });
    const roster = []; for (const o of this.players.values()) roster.push({ id: o.id, name: o.name, look: o.look, v: o.v });
    this.attach(server, p);
    this.players.set(server, p);
    server.send(JSON.stringify({ t: 'welcome', id, v: p.v, can: !CHAT_OFF && (OPEN_CHAT || !!p.u), h: p.h || null, room, players: roster, chat: CHAT_OFF ? [] : this.glog.filter(l => !foul(l.text) && !foul(l.name)) }));
    this.broadcast(JSON.stringify({ t: 'join', id, name: p.name, look, v: p.v }), server);
    if (!this.filtered) for (const o of this.players.values()) if (o.has) o.dirty = true; // the newcomer needs everyone's position
    this.schedule();
    return accept();
  }

  async webSocketMessage(ws, msg) {
    const p = this.players.get(ws); if (!p) return;
    const now = Date.now(); // flood guard: over budget is dropped, and a client that keeps it up is disconnected
    if (now - p.window >= 1000) { p.window = now; p.count = 0; }
    if (++p.count > MAX_MSGS_PER_SEC) { if (++p.strikes > STRIKES_TO_KICK) ws.close(1008, 'too many messages'); return; }
    if (typeof msg === 'string') {
      if (msg.length > MAX_TEXT_FRAME) return;
      let m; try { m = JSON.parse(msg); } catch { return; }
      if (m?.t === 'name') {
        p.name = p.h ? '@' + p.h : OPEN_NAMES ? cleanName(m.name, p.id) : `Student ${p.id}`; this.attach(ws, p);
        this.broadcast(JSON.stringify({ t: 'name', id: p.id, name: p.name }));
      } else if (m?.t === 'look') {
        if (typeof m.look !== 'string' || !LOOK.test(m.look) || m.look === p.look) return;
        p.look = m.look; this.attach(ws, p);
        this.broadcast(JSON.stringify({ t: 'look', id: p.id, look: p.look }));
      } else if (m?.t === 'say' && !CHAT_OFF) this.say(ws, p, m.text, now);
      else if (m?.t === 'g' && !CHAT_OFF) this.gsay(ws, p, m.text, now);
      else if (typeof m?.t === 'string' && m.t.startsWith('tag')) this.tagMsg(p, m, now);
      return; // other types: ignored
    }
    if (msg.byteLength !== STATE_BYTES) return;
    const d = new DataView(msg);
    if (d.getUint8(0) !== 1) return;
    const x = d.getFloat32(4, true), y = d.getFloat32(8, true), z = d.getFloat32(12, true);
    if (!(Math.abs(x) <= BOUND && Math.abs(z) <= BOUND && y > -200 && y < 2000)) return; // also rejects NaN
    p.x = x; p.y = y; p.z = z; p.yaw = d.getUint16(2, true); p.flags = d.getUint8(1) & 0x7f; p.has = true; p.dirty = true; p.rev = (p.rev + 1) | 0; p.saved = false;
    if (!this.timer && this.players.size < 2) this.attach(ws, p); // alone: no tick will save it
    this.schedule(); // the timer doesn't survive hibernation
  }

  say(ws, p, raw, now) { // relayed to people nearby, kept nowhere
    const tell = code => { try { ws.send(JSON.stringify({ t: 'err', code })); } catch {} };
    if (!p.u && !OPEN_CHAT) return tell('signin');
    if (typeof raw !== 'string') return;
    if (now - p.sayAt >= 1000) { p.sayAt = now; p.sayN = 0; }
    if (now - p.minAt >= 60000) { p.minAt = now; p.minN = 0; }
    if (p.sayN >= 4 || p.minN >= 30) return tell('slow');
    p.sayN++; p.minN++;
    let text = clean(raw, 120);
    if (text && foul(text)) { chatLog('say', p, text, 'blocked'); return tell('blocked'); }
    if (text) chatLog('say', p, text, 'sent');
    text = mask(text);
    const out = JSON.stringify({ t: 'say', id: p.id, text }), r2 = SAY_RANGE * SAY_RANGE;
    for (const [to, q] of this.players) {
      if (q === p || (p.has && q.has && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 > r2)) continue;
      try { to.send(out); } catch {}
    }
  }

  poke(text) { this.broadcast(text); } // from the Worker: a note was added or removed

  // ---- campus chat: one conversation across every shard. Stanford sign-ins only; 1 line / 1.5 s, 12 a minute.
  gsay(ws, p, raw, now) {
    const tell = code => { try { ws.send(JSON.stringify({ t: 'err', code, chat: 'g' })); } catch {} };
    if (!p.u && !OPEN_CHAT) return tell('signin');
    if (typeof raw !== 'string') return;
    let text = clean(raw, G_MAX); if (!text) return;
    if (now - p.gMinAt >= 60000) { p.gMinAt = now; p.gMinN = 0; }
    if (now - p.gAt < 1500 || p.gMinN >= 12) return tell('slow');
    if (foul(text)) { chatLog('g', p, text, 'blocked'); return tell('blocked'); }
    chatLog('g', p, text, 'sent');
    p.gAt = now; p.gMinN++; text = mask(text);
    const line = JSON.stringify({ t: 'g', id: p.id, room: p.room, name: p.name, text, at: Date.now(), ok: 2 });
    this.gpush(line);
    if (SHARDS.includes(p.room)) for (const s of SHARDS) if (s !== p.room) roomStub(this.env, s).gpush(line).catch(() => {});
  }
  gpush(line) { // from this room or another shard
    let m; try { m = JSON.parse(line); } catch { return; }
    if (CHAT_OFF || m.ok !== 2 || foul(m.text) || foul(m.name)) return; // from an old instance, or fails the list
    this.glog.push(m); if (this.glog.length > GLOG) this.glog.shift();
    this.broadcast(line);
  }

  // ---- tag. A challenge goes to someone within 40 m; yes starts a game of the two (or adds them to the asker's, up
  // to 8). 5 s countdown, 3 minutes. Whoever is "it" tags by coming within 2.2 m; the new "it" can't be tagged back
  // for 3 s. Least time spent "it" wins.
  tagMsg(p, m, now) {
    const byId = id => { for (const [ws, q] of this.players) if (q.id === id) return [ws, q]; return [null, null]; };
    const send = (q, o) => { for (const [ws, r] of this.players) if (r === q) { try { ws.send(JSON.stringify(o)); } catch {} return; } };
    if (m.t === 'tagask') {
      const [, q] = byId(m.to);
      if (!q || q === p || now - p.askAt < 2000 || !p.has || !q.has || q.game || (p.game && p.game.members.size >= TAG_MAX)) return;
      if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 > TAG_ASK_RANGE ** 2) return;
      p.askAt = now;
      const fun = p.game ? p.game.fun : !!m.fun;
      q.asks.set(p.id, { at: now, from: p, fun });
      send(q, { t: 'tagask', from: p.id, name: p.name, fun, n: p.game ? p.game.members.size : 1 });
      send(p, { t: 'tagsent', to: q.id });
    } else if (m.t === 'tagyes' || m.t === 'tagno') {
      const ask = p.asks.get(m.from); p.asks.delete(m.from);
      if (!ask || now - ask.at > TAG_ASK_MS || ![...this.players.values()].includes(ask.from)) return;
      const a = ask.from;
      if (m.t === 'tagno') return send(a, { t: 'tagno', id: p.id });
      if (p.game) return;
      if (a.game) { if (a.game.members.size >= TAG_MAX) return; this.tagJoin(a.game, p, true); }
      else {
        const g = { id: ++this.gameN, fun: !!ask.fun, members: new Set(), it: null, since: 0, start: now + TAG_COUNT_MS, end: now + TAG_COUNT_MS + TAG_MS, immune: 0, itMs: new Map() };
        this.games.add(g); this.tagJoin(g, a, true); this.tagJoin(g, p, true);
        g.it = Math.random() < 0.5 ? a : p; g.since = g.start;
        this.schedule();
      }
      this.tagState(a.game);
    } else if (m.t === 'tagquit') this.tagLeave(p);
  }
  tagJoin(g, q, quiet) { q.game = g; q.asks.clear(); g.members.add(q); g.itMs.set(q, g.itMs.get(q) ?? 0); if (!quiet) this.tagState(g); }
  tagSend(g, o) { const s = JSON.stringify(o); for (const [ws, q] of this.players) if (g.members.has(q)) { try { ws.send(s); } catch {} } }
  tagState(g) {
    if (!g) return;
    const now = Date.now();
    this.tagSend(g, { t: 'tag', g: { id: g.id, fun: g.fun, it: g.it?.id ?? 0, start: g.start - now, left: g.end - now, immune: Math.max(0, g.immune - now), players: [...g.members].map(q => ({ id: q.id, name: q.name })) } });
  }
  tagLeave(p) {
    const g = p.game; if (!g) return;
    p.game = null; g.members.delete(p);
    try { for (const [ws, q] of this.players) if (q === p) ws.send(JSON.stringify({ t: 'tagend', left: true, it: 0, results: [] })); } catch {}
    if (g.members.size < 2) return this.tagEnd(g);
    if (g.it === p) { const all = [...g.members]; g.it = all[Math.floor(Math.random() * all.length)]; g.since = Math.max(Date.now(), g.start); g.immune = Date.now() + TAG_IMMUNE; }
    this.tagState(g);
  }
  tagEnd(g) {
    const now = Date.now();
    if (g.it && now > g.since) g.itMs.set(g.it, (g.itMs.get(g.it) ?? 0) + Math.min(now, g.end) - g.since);
    const results = [...g.members].map(q => ({ id: q.id, name: q.name, ms: Math.round(g.itMs.get(q) ?? 0) })).sort((a, b) => a.ms - b.ms);
    this.tagSend(g, { t: 'tagend', it: g.it?.id ?? 0, results });
    for (const q of g.members) q.game = null;
    this.games.delete(g);
  }
  tagTick(now) {
    for (const g of [...this.games]) {
      if (now >= g.end) { this.tagEnd(g); continue; }
      const it = g.it; if (now < g.start || now < g.immune || !it?.has) continue;
      for (const q of g.members) {
        if (q === it || !q.has || Math.abs(q.y - it.y) > TAG_DY || (q.x - it.x) ** 2 + (q.z - it.z) ** 2 > TAG_R * TAG_R) continue;
        g.itMs.set(it, (g.itMs.get(it) ?? 0) + now - g.since);
        g.it = q; g.since = now; g.immune = now + TAG_IMMUNE;
        this.tagSend(g, { t: 'tagged', by: it.id, it: q.id });
        this.tagState(g);
        break;
      }
    }
  }

  async webSocketClose(ws, code, reason) { this.drop(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch {} }
  async webSocketError(ws) { this.drop(ws); }

  drop(ws) {
    const p = this.players.get(ws); if (!p) return;
    this.tagLeave(p);
    this.players.delete(ws);
    for (const o of this.players.values()) o.view.delete(p.id); // ids are reused
    this.broadcast(JSON.stringify({ t: 'leave', id: p.id }));
    this.schedule();
  }

  broadcast(data, except = null) {
    for (const ws of this.players.keys()) if (ws !== except) { try { ws.send(data); } catch {} }
  }

  schedule() { // the tick keeps the room awake, so it only runs while there is somebody to tell and something to say
    if (this.players.size >= 2 && !this.timer) { this.idle = 0; this.timer = setInterval(() => this.tick(), TICK_MS); }
    else if (this.players.size < 2 && this.timer) this.rest();
  }
  rest() { // stop ticking so the room can hibernate; positions go into the attachments first
    clearInterval(this.timer); this.timer = null;
    for (const [ws, p] of this.players) if (p.has && !p.saved) this.attach(ws, p);
  }

  entry(d, o, p, gone) {
    d.setUint16(o, p.id, true); d.setUint16(o + 2, p.yaw, true); d.setUint8(o + 4, gone ? p.flags | 0x80 : p.flags);
    d.setFloat32(o + 5, p.x, true); d.setFloat32(o + 9, p.y, true); d.setFloat32(o + 13, p.z, true);
  }

  tick() {
    const filtered = this.players.size > FILTER_ABOVE;
    if (filtered !== this.filtered) { // crowd grew or shrank past the line: everyone gets a full picture once
      this.filtered = filtered;
      for (const p of this.players.values()) { p.view.clear(); if (!filtered && p.has) p.dirty = true; }
    }
    if (this.games.size) this.tagTick(Date.now());
    let moved = 0; for (const p of this.players.values()) if (p.dirty && p.has) moved++;
    if (!moved && !(filtered && this.owed)) { if (++this.idle >= IDLE_TICKS && !this.games.size) this.rest(); return; }
    this.idle = 0;
    const d = this.scratch; d.setUint8(0, 2); d.setUint8(1, 0);
    if (!filtered) { // a small room: one buffer for all
      let n = 0;
      for (const p of this.players.values()) if (p.dirty && p.has) this.entry(d, 4 + n++ * ENTRY_BYTES, p, false);
      d.setUint16(2, n, true);
      this.broadcast(d.buffer.slice(0, 4 + n * ENTRY_BYTES));
    } else { // a crowd: each player hears only about those within range, plus one "gone" when somebody leaves it.
      // Within range, how often depends on how close: every tick inside NEAR_M, every 2nd out to MID_M, every 4th beyond
      // (staggered by id, so the load is even). A player always ends up with everyone's latest position: `owed` keeps the
      // tick going until nothing is waiting.
      const all = [...this.players], inR = VIEW_IN * VIEW_IN, outR = VIEW_OUT * VIEW_OUT, T = this.tickN = (this.tickN + 1) | 0;
      let owed = 0;
      for (const [ws, r] of all) {
        if (!r.has) continue; // hasn't entered the world yet (title screen)
        let n = 0;
        for (const [, q] of all) {
          if (q === r || !q.has) continue;
          const d2 = (q.x - r.x) ** 2 + (q.z - r.z) ** 2, last = r.view.get(q.id);
          if (d2 <= (last !== undefined ? outR : inR)) {
            if (last === q.rev) continue;
            if (last !== undefined && d2 > NEAR2 && ((T + q.id) & (d2 > MID2 ? 3 : 1))) { owed++; continue; }
            this.entry(d, 4 + n++ * ENTRY_BYTES, q, false); r.view.set(q.id, q.rev);
          } else if (last !== undefined) { r.view.delete(q.id); this.entry(d, 4 + n++ * ENTRY_BYTES, q, true); }
        }
        if (!n) continue;
        d.setUint16(2, n, true);
        try { ws.send(d.buffer.slice(0, 4 + n * ENTRY_BYTES)); } catch {}
      }
      this.owed = owed;
    }
    for (const p of this.players.values()) p.dirty = false;
  }

}

// Sign-in codes and notes. One object for the whole site; it wakes for a sign-in or a note write and for one notes read
// per cache period per location, and has no alarm.
export class Campus extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.lastPost = new Map(); // author id -> time of their last note
    this.sql.exec(`CREATE TABLE IF NOT EXISTS otp (eh TEXT PRIMARY KEY, ch TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL, sends INTEGER NOT NULL, win INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, x REAL NOT NULL, y REAL NOT NULL, z REAL NOT NULL, text TEXT NOT NULL, name TEXT NOT NULL, place TEXT NOT NULL, created INTEGER NOT NULL, u TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reports (id TEXT NOT NULL, u TEXT NOT NULL, PRIMARY KEY (id, u))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS hop (mode TEXT NOT NULL, k TEXT NOT NULL, name TEXT NOT NULL, ms INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (mode, k))`);
  }
  row(query, ...args) { return this.sql.exec(query, ...args).toArray()[0]; }

  // eh = HMAC(email), ch = HMAC(code): neither the address nor the code is ever here
  otpStart(eh, ch) {
    const now = Date.now();
    this.sql.exec('DELETE FROM otp WHERE expires < ?', now);
    const r = this.row('SELECT sends, win FROM otp WHERE eh = ?', eh);
    let sends = 1, win = now;
    if (r && now - r.win < OTP_MS) { if (r.sends >= OTP_SENDS) return false; sends = r.sends + 1; win = r.win; }
    this.sql.exec('INSERT OR REPLACE INTO otp (eh, ch, expires, tries, sends, win) VALUES (?, ?, ?, 0, ?, ?)', eh, ch, now + OTP_MS, sends, win);
    return true;
  }
  otpVerify(eh, ch) {
    const r = this.row('SELECT ch, expires, tries FROM otp WHERE eh = ?', eh);
    if (!r || !r.ch || r.expires < Date.now() || ch.length !== r.ch.length) return false;
    let diff = 0; for (let i = 0; i < ch.length; i++) diff |= ch.charCodeAt(i) ^ r.ch.charCodeAt(i); // constant-time
    if (diff === 0) { this.sql.exec(`UPDATE otp SET ch = '' WHERE eh = ?`, eh); return true; } // used once
    if (r.tries + 1 >= OTP_TRIES) this.sql.exec(`UPDATE otp SET ch = '' WHERE eh = ?`, eh); // burned
    else this.sql.exec('UPDATE otp SET tries = tries + 1 WHERE eh = ?', eh);
    return false;
  }

  hopTop(mode) { return this.sql.exec('SELECT name, ms FROM hop WHERE mode = ? AND ms >= ? ORDER BY ms, at LIMIT ?', mode, HOP_MIN[mode], HOP_TOP).toArray().map(r => foul(r.name) ? { ...r, name: 'Student' } : r); }
  hopAdd(mode, k, name, ms) { // a device keeps its best time; the name follows its latest post
    const now = Date.now(), old = this.row('SELECT ms FROM hop WHERE mode = ? AND k = ?', mode, k);
    if (!old) this.sql.exec('INSERT INTO hop (mode, k, name, ms, at) VALUES (?, ?, ?, ?, ?)', mode, k, name, ms, now);
    else if (ms < old.ms) this.sql.exec('UPDATE hop SET name = ?, ms = ?, at = ? WHERE mode = ? AND k = ?', name, ms, now, mode, k);
    else this.sql.exec('UPDATE hop SET name = ? WHERE mode = ? AND k = ?', name, mode, k);
    this.sql.exec('DELETE FROM hop WHERE mode = ? AND k IN (SELECT k FROM hop WHERE mode = ? ORDER BY ms, at LIMIT -1 OFFSET ?)', mode, mode, HOP_KEEP);
    return this.hopTop(mode);
  }

  noteList() {
    return this.sql.exec('SELECT id, x, y, z, text, name, place, created AS at FROM notes WHERE hidden = 0 AND created > ? ORDER BY created DESC LIMIT ?', Date.now() - NOTE_TTL, NOTES_MAX).toArray();
  }
  noteAdd(n) {
    const now = Date.now();
    if (now - (this.lastPost.get(n.u) ?? 0) < NOTE_GAP) return { error: 'rate' };
    this.sql.exec('DELETE FROM notes WHERE created < ?', now - NOTE_TTL);
    const mine = this.row('SELECT COUNT(*) AS c, MAX(created) AS last FROM notes WHERE u = ?', n.u);
    if (mine.last && now - mine.last < NOTE_GAP) return { error: 'rate' };
    if (mine.c >= NOTES_PER_USER) return { error: 'quota' };
    if (this.row('SELECT 1 AS hit FROM notes WHERE hidden = 0 AND (x - ?) * (x - ?) + (z - ?) * (z - ?) < ? AND abs(y - ?) < 4 LIMIT 1', n.x, n.x, n.z, n.z, NOTE_SPACING * NOTE_SPACING, n.y)) return { error: 'near' };
    const id = hex(crypto.getRandomValues(new Uint8Array(6)));
    this.sql.exec('INSERT INTO notes (id, x, y, z, text, name, place, created, u) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id, n.x, n.y, n.z, n.text, n.name, n.place, now, n.u);
    this.sql.exec('DELETE FROM notes WHERE id IN (SELECT id FROM notes ORDER BY created DESC LIMIT -1 OFFSET ?)', NOTES_MAX); // the oldest make room
    this.sql.exec('DELETE FROM reports WHERE id NOT IN (SELECT id FROM notes)');
    if (this.lastPost.size > 2000) this.lastPost.clear();
    this.lastPost.set(n.u, now);
    return { note: { id, x: n.x, y: n.y, z: n.z, text: n.text, name: n.name, place: n.place, at: now } };
  }
  noteDelete(id, u) {
    if (!this.sql.exec('DELETE FROM notes WHERE id = ? AND u = ?', id, u).rowsWritten) return false;
    this.sql.exec('DELETE FROM reports WHERE id = ?', id);
    return true;
  }
  noteReport(id, u) {
    const n = this.row('SELECT u, hidden FROM notes WHERE id = ?', id);
    if (!n) return null;
    if (n.u === u || n.hidden) return { hidden: false }; // your own: nothing happens
    this.sql.exec('INSERT OR IGNORE INTO reports (id, u) VALUES (?, ?)', id, u);
    if (this.row('SELECT COUNT(*) AS c FROM reports WHERE id = ?', id).c < REPORTS_TO_HIDE) return { hidden: false };
    this.sql.exec('UPDATE notes SET hidden = 1 WHERE id = ?', id);
    return { hidden: true };
  }
}
