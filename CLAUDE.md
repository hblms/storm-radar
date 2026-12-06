# Storm Radar (צייד הסערות)

Live at https://hblms.github.io/storm-radar/ (GitHub Pages from `main`, repo root). Push to `main` = deploy.
The owner talks in Hebrew; the UI is Hebrew RTL. Reply in Hebrew.

## Files
- `index.html`: the whole app (HTML + CSS + JS, no build). Leaflet 1.9.4 from cdnjs, Rubik font.
- `sw.js`: minimal service worker, only so phones can show rain-alert notifications.
- `preview.png`: link preview image (og:image) for WhatsApp.
- `tests/smoke.cjs` + `tests/tiles/` (drawn by `tests/make_tiles.py`): Playwright smoke test with a mocked scene whose
  right answers are known; fails if the timing is off. Also `SCENE=dry`, `SCENE=ahead`, `SCENE=tail`. Run all four after any change.
- `tests/hindcast.cjs`: scores the forecast against what the radar really showed later (needs a rainy day + network).
  Any change to the rain logic must not make its numbers worse.

## Data sources (all free, no keys, called from the browser)
- Radar: RainViewer `api.rainviewer.com/public/weather-maps.json`. Limits: colour scheme 2 only, max zoom 7,
  ~100 req/min per IP (over that you get a "key required" image), no nowcast. The map shows only the latest frame
  (512px tiles, `zoomOffset:-1`). The rain logic reads the last 7 frames (1 hour) as 2×2 tiles of 512px at zoom 6
  = a 1024px grid at ~1 km, 4 requests per frame, cached in memory (`gridCache`) and by the browser for 2 days.
- Weather + 700 hPa wind: Open-Meteo (current, hourly, minutely_15; multi-point for the wind arrows).
- Flights: planedata.io (CORS open) first; backups adsb.lol / adsb.fi through `proxy.cors.dev`.
  Photos: Planespotters API. adsb.fi/adsb.lol/OpenSky have no CORS for browsers.
- Location: browser geolocation (https only), fallback IP (get.geojs.io), Nominatim search, long-press on map.

## How the rain logic works (`loadCells` → `analyzeCells` → `renderEta`)
The pure maths sits between `NC-CORE-START` and `NC-CORE-END` in `index.html`; `tests/hindcast.cjs` runs that exact text.
- Colours → dBZ (Universal Blue table). Rain = ≥15 dBZ. Labelled clouds on the map = connected areas ≥22 dBZ (`findCells`).
- Cloud motion (`measureMotion` + `setMotion`): the one vector that best turns each picture of the last hour into the newest
  (soft rain masks, ±128 px around you), blended with the 700 hPa wind. Weight 0.2–0.8 by which of the two re-creates
  the past hour better. No rain nearby → wind only. Measured on real data: radar alone runs a bit slow (rain stuck on
  the hills), wind alone is good, the blend is as good as the better one.
- Today's cloud lifetime (`persistence`): overlap of old pictures (moved) with the newest, fitted as `c·exp(-T/tau)`.
- Minute series (`nowcast`), 120 min: the rain over you in t minutes is at `you + yourSpeed·t − cloudSpeed·(t + pictureAge)`.
  `a[t]` = wet share of a small disc there (grows with the speed uncertainty), `p[t]` = calibrated chance
  (`a·L + (1−L)·wide-area share`, `L = 0.9·c·exp(-age/tau)`), `z[t]` = strength.
- Spells (`summarize`): stretches with `a ≥ 0.5` (or half of their own peak for small far clouds); chance = mean `p` of the
  first 10 min. Timing range shown = ±`slack(min)` (3 + 0.3·lead), taken from the measured errors.
- Picture age (`lag`) = time since the frame timestamp + `LAT` (2 min, a guess) + the user's own correction: the buttons
  "☔ יורד עליי עכשיו" / "☀ יבש אצלי" move the clouds forward by the gap, kept 45 min (`sr_fb`). The frame-vs-frame
  hindcast cannot see this delay, only people outside can.
- "Now" is never decided from one computed position: the owner twice stood in rain at the edge of a narrow band while
  the app said "in 7 min" / "small chance". `tail` = rain anywhere on the stretch between "picture is live" and the
  assumed age → headline "rain now, back edge". A spell starting within 4 min → "מתחיל ממש עכשיו".
  Headline and sub-line must never disagree (no "small chance" next to "you are at the edge of a rain cloud").
- Auto refresh: on return to the tab and every 3 min while open (radar + weather only, `refreshAll(true)`); the answer is
  recounted every minute. 
- Driving mode: `yourSpeed` from GPS; the orange track and its 15/30/60 min marks use the relative motion (`relMotion`).
- The forecast model (Open-Meteo minutely_15) is only a second opinion in the notes.
- What the real-data check showed (Israel, showery winter day, Dec 2026): the big error is not the speed but clouds that
  are born and die on the way. So: never one bare number. Always time + range + chance. Brier 0.047 → 0.030 vs the old
  one-pixel method, 40% fewer false alarms; "stops in" is right ~90% of the time, "arrives in" only ~50–60% on such days.

## UI notes
- Leaflet on an RTL page needs `.leaflet-container{direction:ltr}`, so for `#map` use physical left/right, not inline-start.
- Phone: bottom sheet you drag to any height (saved). ≥900px wide: fixed side panel on the right.
- Starts on a ~20 km radius view (`view20`). No automatic zoom-out to show clouds.
- Rain card (`renderEta`): headline + drops meter (`LV` = the one scale for words/colours) + chips + minute strip
  (`tlHTML`, right-to-left, tap to read a minute) + notes + "איך חישבנו?".
- Wind arrows are off by default. Driving mode 🚗, rain alert 🔔 (refresh every 5 min while open), lightning seconds slider.

## Working rules
- Commit + push only when the owner asks (they test on the live link first).
- GitHub repo settings / Pages API are not reachable from the cloud session; the owner changes settings by hand.
- The cloud environment allows `api.rainviewer.com`, `tilecache.rainviewer.com`, `api.open-meteo.com` (for `tests/hindcast.cjs`).
