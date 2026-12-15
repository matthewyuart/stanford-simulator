---
name: add-campus
description: Put submitted campus simulators on the world map (stanfordsimulator.com/world). Use when the user says "add these campuses", "review submissions", pastes a simulator link with a creator, or asks to update or remove a campus on /world.
---

# Add a campus to the world map

The globe at `/world` (world/index.html, src/world.js) reads one file: `data/world/campuses.json`. Every entry is
`{ id, university, short?, url, creator, handle, lat, lon, added, home? }`. Nothing else needs to change to add a campus.

## 1. Collect the submissions
- **From the Google Form:** submissions land in the form's response sheet. Read it with the Google Sheets connector
  (`get_values`). The columns are: Timestamp, University, Link to your simulator, Your name,
  Your X handle / Email / Instagram, Anything else? There is no location question: you find the coordinates.
  The form is https://docs.google.com/forms/d/e/1FAIpQLSeDLKyQHkLXD91OIkpyRB8-pYQuWwplEx5YjddrNbyVTb9isA/viewform
  Rows already in `campuses.json` (same link host, or same university) are done; list only the new ones.
- **From chat:** the user pastes links and handles. Same fields.

Show the user a short table of the new ones (university, link, creator, @handle, location) and ask which to add.
Never add a campus the user has not approved.

## 2. Check each approved one
- Open the link in the built-in browser (`mcp__Claude_Browser__*`, your own tab). It must load and be a campus
  simulator. Skip and report anything broken, unrelated, adult, hateful or a phishing/login page.
- Location: the form does not ask. Use the campus's main quad or centre (OpenStreetMap or a maps search), as
  "lat, lon" to 4 decimals, and say which point you used.
- Contact: only an X handle goes on the map (`--handle`). If the creator asks for a LinkedIn or portfolio link instead,
  `--link` makes their name link there. An email or Instagram is for reaching the creator only:
  never put it in `campuses.json`, a commit or anything public. With no X handle, leave `--handle` out.
- Name: the official university name; add `--short` only when the default (drops "University of" / " University")
  reads badly.

## 3. Add it
```bash
node tools/add_campus.mjs --university "University of Toronto" --url https://uoftsimulator.com --creator "Kabir" --handle @fund_kabir \
  --loc "43.6629, -79.3957" --where "Ontario, Canada" --colors "#1E3765,#FFFFFF" --abbr UofT
```
Always give `--where` (US state, or "Region, Country": it puts the school in its map region and list group) and
`--colors` (the school's official primary and secondary hex colours: pin, badge and list dot). `--abbr` sets the badge's
letters when the initials read badly (up to 5). Same link again updates the entry. A new link for a school already on the map becomes another version of it (same
pin; the card shows "Visit version 1", "Visit version 2" ... in the order added). `--dry` prints without writing.
To remove a campus, delete its line from `data/world/campuses.json`.

## 4. Look, then ship
- `python3 tools/serve.py <free port>`, open `/world/?c=<id>` in your own tab of the built-in browser: the camera flies
  there and the card shows the name, creator and Visit link. Check the console has no errors.
- `npm run check:fast`, then commit (`World: add <universities>`). Push only when the user says so: a push to `main`
  deploys stanfordsimulator.com.
- Tell the user which were added, which were skipped and why.
