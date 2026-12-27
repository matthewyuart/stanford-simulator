// Online smoke test against a running local worker: `npm run mp` in one terminal, then `npm run mp:test`.
//   node tools/mp_smoke.mjs [http://localhost:8787]
// Needs the local dev switches in .dev.vars (DEV_AUTH=1): sign-in codes come back as dev_code, smoke-* rooms exist, and
// ?devip= stands in for the caller's address so the per-address limits can be tested (and stepped around).
import http from 'node:http';
const base = (process.argv[2] ?? 'http://localhost:8787').replace(/\/$/, ''), run = Date.now().toString(36);
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = 0, ipN = 0;
// set CHAT_OFF to match the worker's kill switch: chat checks are then skipped, and one checks that nothing is relayed
const CHAT_OFF = false, CHAT_CHECK = /\bsays?\b|campus chat|nearby chat|slur list drops|recent lines/;
const check = (name, ok, extra = '') => { if (CHAT_OFF && CHAT_CHECK.test(name)) return console.log(`skip ${name} (chat off)`); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${ok ? '' : extra}`); if (!ok) failed++; };
const newIp = () => `ip-${run}-${++ipN}`;

const state = (x, y, z, yaw = 1000, flags = 0) => { const d = new DataView(new ArrayBuffer(16)); d.setUint8(0, 1); d.setUint8(1, flags); d.setUint16(2, yaw, true); d.setFloat32(4, x, true); d.setFloat32(8, y, true); d.setFloat32(12, z, true); return d.buffer; };
function connect(name, { room = `smoke-${run}`, look, cookie, ip = newIp() } = {}) {
  const url = `${base.replace(/^http/, 'ws')}/api/mp/ws?room=${room}&name=${encodeURIComponent(name)}&devip=${ip}${look ? `&look=${look}` : ''}`;
  const ws = new WebSocket(url, cookie ? { headers: { cookie } } : undefined), c = { ws, text: [], snaps: [], closed: null };
  ws.binaryType = 'arraybuffer';
  ws.onmessage = e => {
    if (typeof e.data === 'string') { if (e.data !== 'pong') c.text.push(JSON.parse(e.data)); else c.pong = true; return; }
    const d = new DataView(e.data), n = d.getUint16(2, true);
    for (let i = 0; i < n; i++) { const o = 4 + i * 17; c.snaps.push({ id: d.getUint16(o, true), yaw: d.getUint16(o + 2, true), flags: d.getUint8(o + 4), x: d.getFloat32(o + 5, true), y: d.getFloat32(o + 9, true), z: d.getFloat32(o + 13, true) }); }
  };
  ws.onclose = e => { c.closed = e.code; };
  c.send = o => ws.send(typeof o === 'string' || o instanceof ArrayBuffer ? o : JSON.stringify(o));
  c.got = (t, f = () => true) => c.text.filter(m => m.t === t && f(m));
  return new Promise((res, rej) => { ws.onopen = () => res(c); ws.onerror = () => rej(new Error('connect failed: ' + url)); });
}
async function api(path, { method = 'GET', body, cookie, ip = newIp(), origin = base, type = 'application/json' } = {}) {
  const headers = {}; if (cookie) headers.cookie = cookie;
  if (method !== 'GET') { if (origin) headers.origin = origin; if (type) headers['content-type'] = type; }
  const r = await fetch(`${base}${path}${path.includes('?') ? '&' : '?'}devip=${ip}`, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null), setCookie: r.headers.get('set-cookie') ?? '', headers: r.headers };
}
async function signIn(email) { // -> the cookie header value
  const s = await api('/api/auth/start', { method: 'POST', body: { email } });
  const v = await api('/api/auth/verify', { method: 'POST', body: { email, code: s.json?.dev_code } });
  return { cookie: v.setCookie.split(';')[0], res: v, start: s };
}
const upgrade = (query, headers = {}) => new Promise(res => { // a raw request: fetch() and WebSocket won't let a script choose its Origin
  http.get(`${base}/api/mp/ws?${query}`, { headers: { connection: 'upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...headers } }, r => res(r.statusCode)).on('upgrade', (r, sock) => { sock.destroy(); res(101); }).on('error', () => res(0));
});

// ---- the room
const status = await fetch(base + '/api/mp/status').then(r => r.json()).catch(() => null);
check('status endpoint', status?.ok === true);
if (!status?.ok) { console.log('no worker at ' + base + ' (npm run mp)'); process.exit(1); }
const a = await connect('Ann'); await wait(200);
check('welcome with empty roster', a.text[0]?.t === 'welcome' && a.text[0].players.length === 0 && a.text[0].v === false);
a.send('ping'); await wait(200); check('ping answered', a.pong === true);
const b = await connect('<b>Bob</b>', { look: 'ft112233aabbcc' }); await wait(300);
const S = c => `Student ${c.text[0].id}`; // no chosen names (worker OPEN_NAMES): signed out, everyone is Student <id>
check('roster lists Ann as a Student with the default look', b.text[0]?.players?.[0]?.name === S(a) && b.text[0].players[0].look === 'mh2a1f199a1a1f' && b.text[0].players[0].v === false);
check('join announced, chosen name ignored, look carried', a.got('join', m => m.name === S(b) && m.look === 'ft112233aabbcc' && m.v === false).length === 1, JSON.stringify(a.text.at(-1)));
a.send(state(12.5, 30, -4)); await wait(300);
const s = b.snaps.at(-1);
check('position relayed', s && s.x === 12.5 && s.y === 30 && s.z === -4 && s.yaw === 1000);
const before = b.snaps.length;
a.send(state(NaN, 0, 0)); a.send(state(99999, 0, 0)); a.send(new ArrayBuffer(5)); await wait(300);
check('bad positions rejected', b.snaps.length === before);
await wait(350); check('no traffic when nobody moves', b.snaps.length === before);
a.send({ t: 'name', name: 'Annie' }); await wait(200);
check('rename ignored: still a Student', b.got('name').length === 1 && b.got('name')[0].name === S(a));
a.send({ t: 'look', look: 'mt00ff00123456' }); a.send({ t: 'look', look: 'zz00ff00123456' }); a.send({ t: 'look', look: '<script>' }); await wait(200);
check('look change relayed, bad looks ignored', b.got('look').length === 1 && b.got('look')[0].look === 'mt00ff00123456' && b.got('look')[0].id === a.text[0].id);
const badLook = await connect('Cy', { look: 'not-a-look' }); await wait(200);
check('bad look in the url becomes the default', a.got('join', m => m.id === badLook.text[0].id)[0]?.look === 'mh2a1f199a1a1f');
a.send({ t: 'mystery', x: 1 }); a.send('not json'); a.send(JSON.stringify({ t: 'name', name: 'x'.repeat(500) })); await wait(200);
check('unknown, broken and oversized frames ignored', a.ws.readyState === 1 && b.got('name').length === 1);
for (let i = 0; i < 100; i++) a.send(state(i, 0, 0)); await wait(400);
check('survives a burst', a.ws.readyState === 1);
check('other sites refused', await upgrade('room=campus', { origin: 'https://evil.example' }) === 403);
badLook.ws.close();

// ---- room names: only the shards exist
const r1 = await connect('r1', { room: 'my-private-room' }), r2 = await connect('r2', { room: 'campus-3' }), r3 = await connect('r3', { room: 'campus-9' }); await wait(200);
check('unknown room names land in campus', r1.text[0]?.room === 'campus' && r3.text[0]?.room === 'campus', `${r1.text[0]?.room} ${r3.text[0]?.room}`);
check('campus-3 is a shard', r2.text[0]?.room === 'campus-3');
r2.ws.close(); r3.ws.close(); // r1 stays in campus to hear about notes

// ---- one address, two sockets (worker MAX_PER_IP)
const oneIp = newIp(), same = []; for (let i = 0; i < 2; i++) same.push(await connect('s' + i, { ip: oneIp, room: `smoke-ip-${run}` }));
const fifth = await connect('s2', { ip: oneIp, room: `smoke-ip-${run}` }); await wait(300);
check('third socket from one address refused', same.every(c => c.ws.readyState === 1) && fifth.text[0]?.code === 'ip' && fifth.ws.readyState >= 2, `state=${fifth.ws.readyState}`);
for (const c of same) c.ws.close();

// ---- accounts
const stan = `smoke${run}@stanford.edu`, other = `smoke${run}@gmail.com`;
check('me without a cookie', (await api('/api/me')).json?.user === null);
check('bad email refused', (await api('/api/auth/start', { method: 'POST', body: { email: 'not an email' } })).status === 400);
check('post from another site refused', (await api('/api/auth/start', { method: 'POST', body: { email: stan }, origin: 'https://evil.example' })).status === 403);
check('post without an origin refused', (await api('/api/auth/start', { method: 'POST', body: { email: stan }, origin: null })).status === 403);
check('post that is not json refused', (await api('/api/auth/start', { method: 'POST', body: `{"email":"${stan}"}`, type: 'text/plain' })).status === 400);
check('oversized body refused', (await api('/api/auth/start', { method: 'POST', body: { email: stan, pad: 'x'.repeat(2000) } })).status === 400);
const st = await api('/api/auth/start', { method: 'POST', body: { email: stan } });
check('start gives a 6-digit dev code', st.status === 200 && st.json?.ok === true && /^\d{6}$/.test(st.json.dev_code ?? ''));
const wrong = st.json.dev_code === '000000' ? '000001' : '000000';
check('wrong code refused', (await api('/api/auth/verify', { method: 'POST', body: { email: stan, code: wrong } })).status === 401);
const ok = await api('/api/auth/verify', { method: 'POST', body: { email: `  ${stan.toUpperCase()} `, code: st.json.dev_code } });
const stanCookie = ok.setCookie.split(';')[0];
check('right code signs in (address case ignored)', ok.status === 200 && ok.json?.user?.email === stan && ok.json.user.stanford === true);
check('cookie is HttpOnly, SameSite=Strict, 30 days', /^ss=[\w-]+\.[\w-]+; HttpOnly; SameSite=Strict; Path=\/; Max-Age=2592000$/.test(ok.setCookie), ok.setCookie);
check('a code works once', (await api('/api/auth/verify', { method: 'POST', body: { email: stan, code: st.json.dev_code } })).status === 401);
const me = await api('/api/me', { cookie: stanCookie });
check('me with the cookie', me.json?.user?.email === stan && me.json.user.stanford === true && me.headers.get('x-content-type-options') === 'nosniff' && me.headers.get('cache-control') === 'no-store');
const [payload, sig] = stanCookie.slice(3).split('.');
const forgedPayload = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), e: 'dean@stanford.edu' })).toString('base64url');
check('forged cookie rejected', (await api('/api/me', { cookie: `ss=${forgedPayload}.${sig}` })).json?.user === null && (await api('/api/me', { cookie: `ss=${payload}.${sig.slice(0, -2)}AA` })).json?.user === null);
const gm = await signIn(other), gmCookie = gm.cookie;
check('other addresses sign in, not as Stanford', gm.res.json?.user?.stanford === false);
check('look-alike domains are not Stanford', (await signIn(`smoke${run}@stanford.edu.evil.com`)).res.json?.user?.stanford === false && (await signIn(`smoke${run}@cs.stanford.edu`)).res.json?.user?.stanford === false);
check('alumni address is Stanford', (await signIn(`smoke${run}@alumni.stanford.edu`)).res.json?.user?.stanford === true);
const burn = `burn${run}@stanford.edu`, bs = await api('/api/auth/start', { method: 'POST', body: { email: burn } });
const bw = bs.json.dev_code === '111111' ? '111112' : '111111';
for (let i = 0; i < 5; i++) await api('/api/auth/verify', { method: 'POST', body: { email: burn, code: bw } });
check('five wrong tries burn the code', (await api('/api/auth/verify', { method: 'POST', body: { email: burn, code: bs.json.dev_code } })).status === 401);
const sends = []; for (let i = 0; i < 3; i++) sends.push((await api('/api/auth/start', { method: 'POST', body: { email: burn } })).json);
check('three codes per address per 10 minutes', sends[0]?.dev_code && sends[1]?.dev_code && sends[2]?.ok === true && sends[2].dev_code === null, JSON.stringify(sends));
const out = await api('/api/auth/logout', { method: 'POST', cookie: stanCookie });
check('logout clears the cookie', out.status === 200 && /^ss=; .*Max-Age=0/.test(out.setCookie), out.setCookie);

// ---- chat: Stanford only, nearby only
const chatRoom = `smoke-chat-${run}`;
const va = await connect('Vera', { room: chatRoom, cookie: stanCookie }), nb = await connect('Near', { room: chatRoom }), fb = await connect('Far', { room: chatRoom }), gb = await connect('Gmail', { room: chatRoom, cookie: gmCookie });
await wait(200);
check('verified flag in welcome and join', va.text[0]?.v === true && nb.text[0]?.players?.[0]?.v === true && gb.text[0]?.v === false && va.got('join', m => m.id === gb.text[0].id)[0]?.v === false);
const forgedWs = await connect('Forged', { room: chatRoom, cookie: `ss=${forgedPayload}.${sig}` }); await wait(150);
check('forged cookie is not verified on the socket', forgedWs.text[0]?.v === false);
forgedWs.ws.close();
va.send(state(0, 30, 0)); nb.send(state(100, 30, 0)); fb.send(state(400, 30, 0)); gb.send(state(5, 30, 0)); await wait(300);
nb.send({ t: 'say', text: 'hello' }); gb.send({ t: 'say', text: 'hello' }); await wait(250);
if (CHAT_OFF) { console.log(`${va.got('say').length === 0 && nb.got('say').length === 0 ? 'ok  ' : 'FAIL'} chat off: nothing relayed`); if (va.got('say').length || nb.got('say').length) failed++; }
check('say needs a sign-in (any address will do)', nb.got('err', m => m.code === 'signin').length === 1 && gb.got('err').length === 0 && va.got('say', m => m.id === gb.text[0].id).length === 1 && nb.text[0]?.can === false && gb.text[0]?.can === true);
va.send({ t: 'say', text: '  hi <b>there</b>\u0007   friends  ' }); await wait(250);
check('say relayed nearby, cleaned', nb.got('say', m => m.text === 'hi bthere/b friends')[0]?.id === va.text[0].id && gb.got('say', m => m.text === 'hi bthere/b friends').length === 1);
check('say not heard 400 m away, not echoed', fb.got('say').length === 0 && va.got('say', m => m.id === va.text[0].id).length === 0);
va.send({ t: 'say', text: '' }); await wait(200);
check('empty say clears the bubble', nb.got('say').at(-1)?.text === '' && nb.got('say', m => m.id === va.text[0].id).length === 2);
await wait(900);
va.send({ t: 'say', text: 'go k y s now' }); va.send({ t: 'say', text: 'kys' }); va.send({ t: 'say', text: 'x'.repeat(300) }); await wait(250);
check('slur list drops a say (spaced out too); long text cut to 120', va.got('err', m => m.code === 'blocked').length === 2 && nb.got('say', m => m.id === va.text[0].id).length === 3 && nb.got('say').at(-1).text.length === 120, JSON.stringify(nb.got('say').map(m => m.text.length)));
va.send({ t: 'name', name: 'kys' }); await wait(200);
check('slur list resets a name', nb.got('name').at(-1)?.name === `Student ${va.text[0].id}`);
await wait(900);
for (let i = 0; i < 7; i++) va.send({ t: 'say', text: 'm' + i }); await wait(300);
check('more than 4 says a second dropped', nb.got('say', m => /^m\d$/.test(m.text)).length === 4 && va.got('err', m => m.code === 'slow').length === 3);
for (const c of [va, nb, fb, gb]) c.ws.close();

// ---- notes
const X = 1000 + Math.floor(Math.random() * 1000), Z = -1000 - Math.floor(Math.random() * 1000), note = { text: 'Best <i>nap</i> spot', x: X, y: 31.26, z: Z, place: 'Meyer Green', name: 'Vera' };
check('notes list is public', Array.isArray((await api('/api/notes')).json?.notes));
check('note needs a sign-in', (await api('/api/notes', { method: 'POST', body: note })).status === 401);
check('note needs a Stanford address', (await api('/api/notes', { method: 'POST', body: note, cookie: gmCookie })).status === 403);
check('note needs a place and text', (await api('/api/notes', { method: 'POST', body: { ...note, place: ' ' }, cookie: stanCookie })).status === 400 && (await api('/api/notes', { method: 'POST', body: { ...note, text: '' }, cookie: stanCookie })).status === 400);
check('note must be on the map', (await api('/api/notes', { method: 'POST', body: { ...note, x: 9000 }, cookie: stanCookie })).status === 400 && (await api('/api/notes', { method: 'POST', body: { ...note, z: 'abc' }, cookie: stanCookie })).status === 400);
check('note text goes through the slur list', (await api('/api/notes', { method: 'POST', body: { ...note, text: 'kys' }, cookie: stanCookie })).json?.error === 'blocked');
check('note post from another site refused', (await api('/api/notes', { method: 'POST', body: note, cookie: stanCookie, origin: 'https://evil.example' })).status === 403);
const made = await api('/api/notes', { method: 'POST', body: note, cookie: stanCookie }), nid = made.json?.note?.id;
check('note created, cleaned', made.status === 200 && made.json.note.text === 'Best inap/i spot' && made.json.note.place === 'Meyer Green' && made.json.note.x === X && !('u' in made.json.note), JSON.stringify(made.json));
const listed = (await api('/api/notes')).json?.notes?.find(n => n.id === nid);
check('note listed without its author id', listed?.text === 'Best inap/i spot' && listed.name === 'Vera' && typeof listed.at === 'number' && Object.keys(listed).sort().join() === 'at,id,name,place,text,x,y,z', JSON.stringify(listed));
await wait(300);
check('note pushed to the room', r1.got('note', m => m.note?.id === nid).length === 1);
check('one note per 30 s', (await api('/api/notes', { method: 'POST', body: { ...note, x: X + 50 }, cookie: stanCookie })).status === 429);
const stan2 = (await signIn(`smoke2${run}@stanford.edu`)).cookie;
check('no second note within 4 m', (await api('/api/notes', { method: 'POST', body: { ...note, x: X + 2 }, cookie: stan2 })).status === 409);
const made2 = await api('/api/notes', { method: 'POST', body: { ...note, x: X + 20, text: 'second' }, cookie: stan2 }), nid2 = made2.json?.note?.id;
check('another author can pin 20 m away', made2.status === 200);
check('only the author deletes', (await api(`/api/notes/${nid}`, { method: 'DELETE', cookie: stan2 })).status === 404 && (await api(`/api/notes/${nid}`, { method: 'DELETE' })).status === 401);
check('delete from another site refused', (await api(`/api/notes/${nid}`, { method: 'DELETE', cookie: stanCookie, origin: 'https://evil.example' })).status === 403);
check('report needs a sign-in', (await api(`/api/notes/${nid2}/report`, { method: 'POST', body: {} })).status === 401);
await api(`/api/notes/${nid2}/report`, { method: 'POST', body: {}, cookie: stan2 }); // your own: doesn't count
for (const c of [stanCookie, gmCookie, gmCookie]) await api(`/api/notes/${nid2}/report`, { method: 'POST', body: {}, cookie: c }); // one person twice: counts once
check('two reporters do not hide a note', (await api('/api/notes')).json.notes.some(n => n.id === nid2));
const rep3 = await api(`/api/notes/${nid2}/report`, { method: 'POST', body: {}, cookie: (await signIn(`smoke3${run}@gmail.com`)).cookie });
check('three reporters hide it', rep3.status === 200 && !(await api('/api/notes')).json.notes.some(n => n.id === nid2));
const del = await api(`/api/notes/${nid}`, { method: 'DELETE', cookie: stanCookie }); await wait(300);
check('author deletes; gone from the list', del.status === 200 && !(await api('/api/notes')).json.notes.some(n => n.id === nid));
check('removals pushed to the room', r1.got('unnote', m => m.id === nid).length === 1 && r1.got('unnote', m => m.id === nid2).length === 1);
await api(`/api/notes/${nid2}`, { method: 'DELETE', cookie: stan2 });
r1.ws.close();

// ---- campus chat and tag (same room; the smoke room doesn't relay to the real shards)
{
  const room = `smoke-g-${run}`;
  const c1 = await connect('Gina', { room, cookie: stanCookie }), c2 = await connect('Hal', { room }); await wait(300);
  c2.send({ t: 'g', text: 'hello' }); await wait(200);
  check('campus chat needs a sign-in', c2.got('err', m => m.code === 'signin' && m.chat === 'g').length === 1 && c1.got('g', m => m.text === 'hello').length === 0);
  c1.send({ t: 'g', text: 'what the fuck is this shit, so classy' }); await wait(300);
  const g = c2.got('g', m => m.text !== 'hello')[0];
  check('campus chat reaches the room, swearing starred', g?.text === 'what the f*** is this s***, so classy' && g.name === S(c1) && typeof g.at === 'number', JSON.stringify(g));
  c1.send({ t: 'g', text: 'again' }); await wait(200);
  check('campus chat slowed to one line per 1.5 s', c1.got('err', m => m.code === 'slow' && m.chat === 'g').length === 1);
  await wait(1500); c1.send({ t: 'g', text: 'kys' }); await wait(200);
  check('campus chat refuses slurs', c1.got('err', m => m.code === 'blocked' && m.chat === 'g').length === 1);
  // Sign in with Google / X (DEV_AUTH stands in for the provider: ?dev=)
  const oauth = async q => { const r = await fetch(`${base}/api/auth/${q}&devip=${newIp()}`, { redirect: 'manual' }); return { status: r.status, to: r.headers.get('location'), cookie: (r.headers.getSetCookie?.() ?? []).map(c => c.split(';')[0]).find(c => c.startsWith('ss=')) }; };
  const go = await oauth(`google?dev=${encodeURIComponent('player@gmail.com')}`), gx = await oauth('x?dev=Tester_1');
  check('Google sign-in sets a session and comes home', go.status === 302 && go.to === '/?signin=google' && !!go.cookie, JSON.stringify(go));
  const meG = await (await fetch(`${base}/api/me?devip=${newIp()}`, { headers: { cookie: go.cookie } })).json();
  check('Google session is the verified email, not Stanford', meG.user?.email === 'player@gmail.com' && meG.user.stanford === false && meG.google === true, JSON.stringify(meG));
  const cx = await connect('anything', { room, cookie: gx.cookie }), cg = await connect('anything', { room, cookie: go.cookie }); await wait(300);
  check('X sign-in: named by the @handle, may chat', cx.text[0]?.can === true && c1.got('join', m => m.id === cx.text[0].id)[0]?.name === '@Tester_1', JSON.stringify(c1.got('join').map(m => m.name)));
  check('Google sign-in: still a Student, may chat', cg.text[0]?.can === true && c1.got('join', m => m.id === cg.text[0].id)[0]?.name === S(cg));
  cx.send({ t: 'g', text: 'hi from x' }); await wait(300);
  check('campus chat line from X carries the handle', c2.got('g', m => m.text === 'hi from x')[0]?.name === '@Tester_1');
  const fake = await connect('@Tester_1', { room }); await wait(300);
  check('nobody else may take an @ name', c1.got('join', m => m.id === fake.text[0]?.id)[0]?.name === S(fake)); fake.ws.close();
  check('a provider with no keys and no dev stand-in is off', (await fetch(`${base}/api/auth/google/callback?code=x&state=y&devip=${newIp()}`, { redirect: 'manual' })).headers.get('location') !== null);
  cx.ws.close(); cg.ws.close();
  const c3 = await connect('Ivy', { room }); await wait(300);
  check('newcomers get the recent lines', c3.text[0]?.chat?.some(m => m.text.startsWith('what the f***')), JSON.stringify(c3.text[0]?.chat));
  c1.send({ t: 'say', text: 'bitch please' }); await wait(200);
  check('nearby chat starred too', c2.got('say', m => m.text === 'b**** please').length === 1);
  // tag
  const idOf = c => c.text[0].id;
  c1.send(state(0, 30, 0)); c2.send(state(30, 30, 0)); c3.send(state(500, 30, 0)); await wait(300);
  c1.send({ t: 'tagask', to: idOf(c3), fun: true }); await wait(200);
  check('tag challenge needs to be within 40 m', !c3.got('tagask').length);
  c1.send({ t: 'tagask', to: idOf(c2), fun: true }); await wait(200);
  const askd = c2.got('tagask')[0];
  check('tag challenge delivered', askd?.from === idOf(c1) && askd.name === S(c1) && askd.fun === true && c1.got('tagsent').length === 1, JSON.stringify(askd));
  c2.send({ t: 'tagyes', from: idOf(c1) }); await wait(200);
  const st = c1.got('tag').at(-1)?.g;
  check('tag game starts for both, 5 s countdown', st && st.players.length === 2 && st.start > 4000 && st.left > 180000 && [idOf(c1), idOf(c2)].includes(st.it) && c2.got('tag').length >= 1 && st.fun === true, JSON.stringify(st));
  const [itC, runC] = st.it === idOf(c1) ? [c1, c2] : [c2, c1];
  itC.send(state(30, 30, 1)); runC.send(state(30, 30, 0)); await wait(400);
  check('no tags during the countdown', !c1.got('tagged').length);
  await wait(st.start - 200);
  itC.send(state(30.5, 30, 0.5)); await wait(400);
  const tg = c1.got('tagged')[0];
  check('touching tags', tg?.by === idOf(itC) && tg.it === idOf(runC) && c2.got('tagged').length === 1, JSON.stringify(c1.got('tagged')));
  runC.send(state(30.2, 30, 0.2)); await wait(400);
  check('no tag-backs for 3 s', c1.got('tagged').length === 1);
  runC.send({ t: 'tagquit' }); await wait(300);
  const fin = itC.got('tagend')[0];
  check('a quit with two players ends it, with times', fin && fin.results.length === 1 && runC.got('tagend', m => m.left).length === 1, JSON.stringify(itC.got('tagend')));
  for (const c of [c1, c2, c3]) c.ws.close();
}

const authIp = newIp(), authCodes = []; for (let i = 0; i < 14; i++) authCodes.push((await api('/api/auth/start', { method: 'POST', body: { email: `rl${i}${run}@stanford.edu` }, ip: authIp })).status);
check('auth limited per address (about 10 a minute)', authCodes.includes(429) && authCodes[0] === 200, authCodes.join());
const noteIp = newIp(), noteCodes = []; for (let i = 0; i < 14; i++) noteCodes.push((await api('/api/notes', { method: 'POST', body: { ...note, text: '' }, cookie: stanCookie, ip: noteIp })).status);
check('note writes limited per address (about 10 a minute)', noteCodes.includes(429) && noteCodes[0] === 400, noteCodes.join());
const wsIp = newIp(), wsCodes = []; for (let i = 0; i < 36; i++) wsCodes.push(await upgrade(`room=smoke-rl-${run}&devip=${wsIp}`));
check('socket upgrades limited per address (about 30 a minute)', wsCodes.includes(429) && wsCodes[0] === 101, wsCodes.join());
const apiIp = newIp(), apiCodes = await Promise.all(Array.from({ length: 140 }, () => api('/api/mp/status', { ip: apiIp }).then(r => r.status)));
check('other api calls limited per address (about 120 a minute)', apiCodes.includes(429) && apiCodes.includes(200));

// ---- capacity and interest filtering
const fill = []; for (let i = 0; i < 118; i++) fill.push(await connect('p' + i)); await wait(500);
check('120 fit', fill.every(c => c.ws.readyState === 1) && a.ws.readyState === 1 && b.ws.readyState === 1);
const over = await connect('over'); await wait(300);
check('121st told the room is full', over.text[0]?.t === 'full' && over.ws.readyState >= 2, `close=${over.closed} state=${over.ws.readyState}`);
const [p, q, far] = fill, idOf = c => c.text[0].id;
p.send(state(0, 30, 0)); q.send(state(100, 30, 0)); far.send(state(1000, 30, 0)); await wait(400);
for (const c of [p, q, far, fill[5]]) c.snaps.length = 0;
p.send(state(1, 30, 0)); await wait(300);
check('in a crowd, moves reach players within 300 m only', q.snaps.some(s => s.id === idOf(p) && s.x === 1) && !far.snaps.some(s => s.id === idOf(p)));
check('players without a position hear nothing', fill[5].snaps.length === 0);
far.send(state(200, 30, 0)); await wait(300);
check('walking into range shows the people standing there', far.snaps.some(s => s.id === idOf(p) && s.x === 1) && far.snaps.some(s => s.id === idOf(q) && s.x === 100) && p.snaps.some(s => s.id === idOf(far) && s.x === 200));
q.snaps.length = 0; far.send(state(900, 30, 0)); await wait(300);
check('walking out of range sends one "gone"', q.snaps.filter(s => s.id === idOf(far)).length === 1 && (q.snaps.find(s => s.id === idOf(far)).flags & 0x80) === 0x80, JSON.stringify(q.snaps));
b.ws.close(); await wait(300);
check('leave announced', a.got('leave').length >= 1);
for (const c of [a, ...fill]) c.ws.close();

// ---- fountain hop board (no sign-in; names checked)
const hopDev = [...crypto.getRandomValues(new Uint8Array(16))].map(v => v.toString(16).padStart(2, '0')).join(''), hopName = 'Smoke ' + run;
const hopPost = body => api('/api/hop?mode=regular', { method: 'POST', body });
check('hop board lists', Array.isArray((await api('/api/hop?mode=regular')).json?.times));
check('hop: swearing in a name refused', (await hopPost({ ms: 90000, name: 'sh1thead', dev: hopDev })).json?.error === 'name');
check('hop: slur in a name refused', (await hopPost({ ms: 90000, name: 'r3tard', dev: hopDev })).json?.error === 'name');
check('hop: impossible time refused', (await hopPost({ ms: 3000, name: hopName, dev: hopDev })).json?.error === 'time');
check('hop: post from another site refused', (await api('/api/hop?mode=regular', { method: 'POST', body: { ms: 90000, name: hopName, dev: hopDev }, origin: 'https://evil.example' })).status === 403);
check('hop: a regular time under a minute refused', (await hopPost({ ms: 59999, name: hopName, dev: hopDev })).json?.error === 'time');
const hopOk = await hopPost({ ms: 7199000, name: hopName, dev: hopDev }); // (a slow time: it never crowds a real board)
check('hop: a clean name and time accepted', hopOk.status === 200 && Array.isArray(hopOk.json?.times), JSON.stringify(hopOk.json));
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
