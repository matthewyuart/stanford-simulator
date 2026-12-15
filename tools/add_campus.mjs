#!/usr/bin/env node
// Put a campus simulator on the world map (stanfordsimulator.com/world): adds or updates one entry in data/world/campuses.json.
//   node tools/add_campus.mjs --university "Harvard University" --url https://... --creator "Devin" --handle @dev1niscoool --loc "<where>"
//   --loc takes "42.3744, -71.1169", or a Google Maps link (…/@42.37,-71.11,15z, …!3d42.37!4d-71.11, ?q=42.37,-71.11;
//   maps.app.goo.gl short links are followed). Optional: --id harvard (default: from the name), --short "Harvard",
//   --school <id> (make it a version of that school), --where "Ohio" or "Ontario, Canada" (state or region, country:
//   it decides the map region), --colors "#BB0000,#666666" (school primary, secondary: pin and badge),
//   --abbr OSU (the badge's letters, up to 5; default: initials), --link https://... (a page the creator's name links to,
//   only when they ask for it), --with @a,@b (co-creators' X handles), --dry.
// Same link again = an update, not a duplicate. A new link for a school that is already on the map becomes another
// version of it (same pin; the card lists Version 1, Version 2 ... in the order they were added).
// Then `npm run check` and push.
import fs from 'node:fs';
import path from 'node:path';

const FILE = path.resolve(import.meta.dirname, '../data/world/campuses.json');
const args = {}; for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (!a.startsWith('--')) continue; const k = a.slice(2), v = process.argv[i + 1]; if (!v || v.startsWith('--')) args[k] = true; else { args[k] = v; i++; } }
const die = m => { console.error('add_campus: ' + m); process.exit(1); };
if (!args.university || !args.url || !args.loc) die('need --university, --url and --loc (see the top of this file)');

let url; try { url = new URL(String(args.url).trim()); } catch { die(`not a link: ${args.url}`); }
if (!/^https?:$/.test(url.protocol)) die('the link must be http(s)');
const handle = String(args.handle ?? '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, '').replace(/[/?].*$/, '');
if (handle && !/^\w{1,15}$/.test(handle)) die(`not an X handle: ${args.handle}`);

async function where(s) {
  s = String(s).trim();
  let m = s.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (m) return [+m[1], +m[2]];
  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl)\//.test(s)) { const r = await fetch(s, { redirect: 'manual' }); const to = r.headers.get('location'); if (!to) die(`could not follow ${s}`); return where(to); }
  for (const re of [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /[?&](?:q|query|ll|center)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/]) { m = s.match(re); if (m) return [+m[1], +m[2]]; }
  die(`no coordinates in "${s}": give "lat, lon" (right-click the campus in Google Maps and copy the numbers)`);
}
const [lat, lon] = await where(args.loc);
if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) die(`coordinates out of range: ${lat}, ${lon}`);

const reg = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const id = String(args.id ?? args.short ?? args.university).toLowerCase().replace(/^university of /, '').replace(/ university$/, '').normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
if (!id) die('could not make an id; pass --id');
const host = u => { try { return new URL(u).host.replace(/^www\./, '') + new URL(u).pathname.replace(/\/$/, ''); } catch { return ''; } };
const entry = {
  id, university: String(args.university).trim(), ...(args.short ? { short: String(args.short).trim() } : {}), url: url.href,
  creator: String(args.creator ?? '').trim(), handle, lat: +lat.toFixed(4), lon: +lon.toFixed(4), added: new Date().toISOString().slice(0, 10),
  ...(args.where ? { where: String(args.where).trim() } : {}),
  ...(args.abbr ? { abbr: String(args.abbr).trim().slice(0, 5) } : {}),
  ...(args.link ? { link: String(args.link).trim() } : {}),
  ...(args.with ? { with: String(args.with).split(',').map(h => h.trim().replace(/^@/, '')).filter(h => /^\w{1,15}$/.test(h)) } : {}),
};
if (args.colors) { const cs = String(args.colors).split(',').map(x => x.trim()); if (!cs.every(x => /^#[0-9a-fA-F]{6}$/.test(x))) die('--colors wants "#rrggbb,#rrggbb"'); entry.colors = cs.slice(0, 2); }
const i = reg.campuses.findIndex(c => host(c.url) === host(entry.url));
const was = i >= 0 ? reg.campuses[i] : null;
const sib = !was && (reg.campuses.find(c => (c.school || c.id) === (args.school || id)) ?? reg.campuses.find(c => c.id === id));
if (was) reg.campuses[i] = { ...was, ...entry, id: was.id, added: was.added ?? entry.added, ...(was.school ? { school: was.school } : {}), ...(was.home ? { home: true } : {}) };
else if (sib) { // another simulator of a school that is already on the map: a new version on the same dot
  const school = sib.school || sib.id; sib.school = school;
  let n = 2; while (reg.campuses.some(c => c.id === `${school}-${n}`)) n++;
  Object.assign(entry, { id: args.id && args.id !== id ? args.id : `${school}-${n}`, school, university: sib.university, lat: sib.lat, lon: sib.lon, ...(sib.short ? { short: sib.short } : {}), ...(sib.where ? { where: sib.where } : {}), ...(sib.colors ? { colors: sib.colors } : {}), ...(sib.abbr ? { abbr: sib.abbr } : {}) });
  reg.campuses.push(entry);
} else reg.campuses.push(entry);
if (!(was ?? entry).where) console.warn('add_campus: no --where given; the map files it by position only. Add --where "State" or "Region, Country".');
console.log(`${was ? 'updated' : sib ? `added as another version of ${entry.school}:` : 'added'} ${JSON.stringify(was ? reg.campuses[i] : entry)}`);
console.log(`${reg.campuses.length} simulators. Check it at /world/?c=${was ? was.id : entry.id}`);
if (!args.dry) fs.writeFileSync(FILE, JSON.stringify(reg, null, 2).replace(/\{\n\s+("id"[^}]*?)\n\s+\}/g, (_, b) => '{ ' + b.replace(/\s*\n\s*/g, ' ') + ' }') + '\n');
