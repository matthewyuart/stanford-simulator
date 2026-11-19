# Start here (for you and your coding agent)

Paste this to your agent (Claude Code, Cursor, Codex, anything that can run a terminal):

```text
Clone https://github.com/matthewyuart/stanford-simulator, read START.md and AGENTS.md in it, get the game running
locally, then ask me what I want to change.
```

The repo is private: you need to be added as a collaborator first, and `gh auth login` (or git over SSH) must work on your machine.

## Set up (about a minute)

```bash
gh repo clone matthewyuart/stanford-simulator && cd stanford-simulator
npm install
npx playwright install chromium   # once: the check uses it to start the game in a headless browser
python3 tools/serve.py 5190       # the game at http://localhost:5190/ (no build step: edit a file, reload)
```

- `python3 tools/serve.py` has no multiplayer, chat or leaderboard. For those: `npm run mp`, then http://localhost:8787/.
  No Cloudflare account is needed for either.
- Where things are: the table in `README.md`. How to look at the game from an agent, the art direction, and the frame
  budget: `AGENTS.md`. Read both before changing anything.

## Ship a change

Pushing to `main` puts it live on https://stanfordsimulator.com a few minutes later. Everyone with push access can do it.

```bash
npm run check                 # about 3 minutes: must say "all checks passed"
git pull --rebase origin main # others push too
git push origin main
```

Then watch the run: `gh run watch` (or the Actions tab). The Deploy workflow:

1. runs `npm run check` again on a clean machine: every file parses, the build is complete, the server, multiplayer,
   chat and leaderboard work, and the game starts in a headless browser with no script errors;
2. deploys only if all of that passed;
3. checks the live site, and puts the previous version back by itself if the live site is unhealthy.

If the run is red, nothing you pushed is live and the site is still on the last good version. Fix it and push again.
Not sure about a change? Push a branch and open a pull request instead: the same checks run there and nothing deploys.

## Rules that keep the game up

- Never push with a failing `npm run check`. `npm run check:fast` (a few seconds) is fine while iterating; run the full one before pushing.
- The check proves the game starts. It does not prove your feature works or looks right: play it locally first, and
  after the deploy open the live site and try it.
- Never commit secrets (`.dev.vars`, tokens). You do not need the Cloudflare login: GitHub deploys.
- `labs/` is local only and must not be imported from `src/` (the build fails if it is).
- Changing `worker/index.js` storage (the `CREATE TABLE` lines, Durable Object classes, `wrangler.jsonc` migrations)
  cannot be rolled back automatically. Ask in the group chat first.
- Changing building geometry needs the boot pack re-baked (`node tools/bake_boot.mjs --url http://localhost:5190`), or loading gets slow.
- Leave a short note in `docs/AGENTS-LOG.md`: what changed, where, anything not done.

## If the live site breaks anyway

```bash
npm run check:live                       # what is wrong
gh workflow run Deploy                   # redeploy main
git revert <bad commit> && git push      # or undo the change; the push redeploys
```
