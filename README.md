# Stanford Simulator

A walkable, 1:1 stylised Stanford in the browser (Genshin Impact / Breath of the Wild look), built from USGS LiDAR
and OpenStreetMap. Three.js r160 and plain ES modules: the source runs as-is in development, and esbuild bundles it for the web.

Split out of [Triton](https://github.com/matthewyuart/triton), the exploration engine it grew up in.

## Contributing

New here, or pointing a coding agent at this repo? Read [START.md](START.md): setup, the checks, and how a push to `main` goes live.

## Run it

```bash
python3 tools/serve.py 5190
```

Open http://localhost:5190/. The server only answers on this machine. No install needed.

| Page | Where |
|---|---|
| The map | http://localhost:5190/ |
| Tree, grass and fountain labs (local only) | http://localhost:5190/labs/treelab.html, `grasslab.html`, `fountainlab.html` |
| Sky tuner (local only) | `triton.skyPanel()` in the console on the map |
| Google 3D Tiles reference (local only) | press G on the map |

Debug snapshots (`triton.snap(name)`) are written to `.snaps/`, which is git-ignored.

## Layout

| Path | What |
|---|---|
| `index.html` | the page: loading screen, then `src/stanford.js` |
| `src/stanford.js` | the Stanford scene: terrain, ground paint, buildings, trees, props, world wiring |
| `src/kit.js` | app shell: renderer, shading, input, movement, camera rigs, jump, web-swing |
| `src/settings.js` | the one panel: keybinds, abilities, display, online |
| `src/player.js` | the student and the bike: rig, poses, wheel contact |
| `src/landmarks-*.js`, `src/row-*.js`, `src/png-garden.js`, `src/fountains.js` | hand-modelled landmarks |
| `src/nature.js`, `trees.js`, `sky.js`, `clouds.js`, `minimap.js`, `areas.js` | grass and trees, sky and time of day, minimap, place names |
| `src/net.js`, `worker/` | multiplayer: the browser client and the Cloudflare room |
| `labs/` | local-only tuning tools. Never in the public build |
| `tools/` | `serve.py` (dev server), `build.mjs` (public build), `check.mjs` (`npm run check`: everything that must pass before a deploy), `mp_smoke.mjs`, `boot_check.mjs`, `live_check.mjs`, data builders |
| `.github/workflows/` | `check.yml` (branches and pull requests), `deploy.yml` (push to `main` deploys, with rollback) |
| `data/` | baked data; `data/pack/` is what the page loads |
| `AGENTS.md`, `docs/` | rules for agents (read first), change log, requests |

## Building and deploying

The public site is `dist/`, written by `tools/build.mjs`: bundled, minified, content-hashed, about 2.5 MB over the wire and
about 20 requests. It holds only what the script writes, and the build fails if lab code or dev tools reach it.

```bash
npm install
```

```bash
npm run mp
```

That builds and serves the real thing on Cloudflare's local runtime at http://localhost:8787 (no account needed). Open two
windows to see each other. `npm run mp:test` checks the room while it runs.

To publish, on an account you own:

```bash
npx wrangler login
```

```bash
npm run deploy
```

Static files, the rooms and the API deploy together as one Worker. `vercel.json` still builds the same `dist/` (single-player: Vercel has no worker
behind it).

### Going live (once)

1. **Session key.** Sign-in does not work without it (the API answers 503 rather than fall back to a built-in key):
   `openssl rand -base64 48 | npx wrangler secret put SESSION_SECRET`. Changing it later signs everybody out.
2. **Mail for sign-in codes**, one of:
   - Cloudflare Email Service: onboard `stanfordsimulator.com` for sending in the dashboard (Email > Email Sending), then uncomment
     `"send_email": [{ "name": "EMAIL" }]` in `wrangler.jsonc`. It only reaches arbitrary recipients once the domain is onboarded and the plan allows it.
   - Resend: verify the domain at resend.com, then `npx wrangler secret put RESEND_API_KEY`. The free tier is 100 mails a day.

   Either way `MAIL_FROM` in `wrangler.jsonc` must be an address on the verified domain. If both are set, Email Service is tried first and Resend is the fallback.
3. **Domain.** Add the zone to the account, then uncomment `"routes"` in `wrangler.jsonc` (custom domains for the apex and `www`). Redirect `www` to the
   apex (a Redirect Rule): the session cookie belongs to one host.
4. **Rate limits** need nothing created: the four `ratelimits` entries in `wrangler.jsonc` are enough (their `namespace_id`s only have to be unique in the account).
5. `npm run deploy`, then check `https://stanfordsimulator.com/api/me` says `"auth": true`, sign in once, and watch `npx wrangler tail` for `mail:` errors.

Never set `DEV_AUTH` in production. It lives in `.dev.vars` (git-ignored, local only), where it makes `/api/auth/start` hand back the code instead of mailing it;
the worker also ignores it on any host but localhost.

## Multiplayer

`worker/index.js` (the header has the full wire and HTTP protocol) and `src/net.js`.

- **One world.** Everyone lands in the room `campus`: up to 120 players. When it is full the client tries `campus-2` … `campus-8` (960 in all); no other room
  names exist. Clients send their position 10 times a second, only while moving, never from the title screen and never when alone; the room sends one
  batched update per tick. Above 24 players each client only hears about players within 300 m. A room where nobody has moved for 3 s stops ticking and hibernates.
- **Looks and names** travel with the connection (`triton.net.setLook`, `setName`); names go through a small slur list.
- **Accounts** are an email and a 6-digit code, no password. The session is a signed, HttpOnly cookie (30 days). Nothing about an account is stored on the
  server: codes are kept as HMACs for 10 minutes, and the email exists only inside the user's own cookie.
- **Chat** (Stanford addresses only: `stanford.edu`, `alumni.stanford.edu`): press `/`, type, Enter. The bubble fills in live for people within 150 m and fades
  after 6 s. Nothing is stored.
- **Notes** (Stanford addresses only): press `N` at a named place. 140 characters, 14 days, 20 per person, 400 in all; anyone signed in can report one and
  three reports hide it. Stored with an HMAC author id, never the email. Changes are pushed down the room sockets, so clients poll the list only every 5 minutes.
- **Limits**: per address 5 sign-in calls, 20 socket upgrades, 10 note writes and 120 other API calls a minute, and 4 sockets per room; 4 chat updates a second
  and 30 a minute per player; POST/DELETE only from this site's own pages.

`npm run mp` runs all of it locally (http://localhost:8787, no account needed); `npm run mp:test` checks it while it runs.

What it does not do yet: server-side movement checks (clients are trusted, within the map bounds), showing remote players' bikes (riders look like fast
runners), moderation beyond the slur list, rate limits and reports (there is no admin tool: a bad note is removed with three reports or by hand in the
Durable Object's SQLite), blocking or muting a player, signing out other devices (sessions are stateless and last 30 days).

What it costs on the $5/month Workers plan, from [Cloudflare's pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) (Nov 2026).
Incoming socket messages bill at 20:1, outgoing ones are free, static files are free:

| | Included | Beyond that |
|---|---|---|
| Movement (10 messages a second while moving) | about 555 player-hours a month | about $0.27 per 1,000 player-hours |
| Room time awake (128 MB) | about 868 hours a month (one room all month is 720) | about $0.006 per room-hour |
| Sign-in, notes, chat | effectively all of it | chat is 1/20 of a request per update |

Roughly: 100 players online around the clock, moving 60% of the time, is about $17 a month in all; 960 around the clock (all eight rooms full) is about
$150, almost all of it movement messages. A launch spike costs little: it is player-hours that bill, not the peak. Halving the send rate
(`SEND_MS` in `net.js`, with a longer `DELAY_MS`) halves the largest line.

## Data and licences

- Map data © OpenStreetMap contributors (ODbL).
- Elevation and trees: USGS 3DEP LiDAR (public domain).
- Vendored: three.js r160 (MIT), 3d-tiles-renderer 0.3.39 (Apache-2.0, local only).
- The Google 3D Tiles layer is a local tuning aid only: it is never shipped, and nothing is derived from it.
- The raw LiDAR (~800 MB) is not in the repo. Re-fetch it with `tools/lidar_fetch.py` (see `tools/lidar_README.md`).
