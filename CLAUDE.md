# Storm Radar (צייד הסערות)

Live at https://hblms.github.io/storm-radar/ (GitHub Pages from `main`, repo root). Push to `main` = deploy.
The owner talks in Hebrew; the UI is Hebrew RTL. Reply in Hebrew.

## Files
- `index.html`: the whole app (HTML + CSS + JS, no build). Leaflet 1.9.4 from cdnjs, Rubik font.
- `sw.js`: minimal service worker, only so phones can show rain-alert notifications.
- `preview.png`: link preview image (og:image) for WhatsApp.
- `tests/smoke.cjs` + `tests/tiles/`: Playwright smoke test with mocked data (see header of the file).

## Data sources (all free, no keys, called from the browser)
- Radar: RainViewer `api.rainviewer.com/public/weather-maps.json`. Limits: colour scheme 2 only, max zoom 7,
  ~100 req/min per IP (over that you get a "key required" image), no nowcast. Only the latest frame is shown;
  tiles are 512px with `zoomOffset:-1`.
- Weather + 700 hPa wind: Open-Meteo (current, hourly, minutely_15; multi-point for the wind arrows).
- Flights: planedata.io (CORS open) first; backups adsb.lol / adsb.fi through `proxy.cors.dev`.
  Photos: Planespotters API. adsb.fi/adsb.lol/OpenSky have no CORS for browsers.
- Location: browser geolocation (https only), fallback IP (get.geojs.io), Nominatim search, long-press on map.

## How the rain logic works (`loadCells` → `analyzeCells` → `renderEta`)
- Radar tiles at z7 are read into a canvas, colours mapped to dBZ (Universal Blue table), 2×2 max-pooled grid.
- Cells = connected components ≥22 dBZ. "Rain over me" uses ≥15 dBZ at your exact pixel only.
- The radar picture is ~10 min old: clouds are shifted downwind by age × 700 hPa wind before any timing.
- Motion is relative: cloud vector minus your own GPS velocity in driving mode (`relMotion`).
- Rain over you: walk upwind across the grid to the back edge → stop time, mm, trend, strong part, next cloud.
- One combined answer: radar first, the forecast model only as a second opinion.

## UI notes
- Leaflet on an RTL page needs `.leaflet-container{direction:ltr}`, so for `#map` use physical left/right, not inline-start.
- Phone: bottom sheet you drag to any height (saved). ≥900px wide: fixed side panel on the right.
- Starts on a ~20 km radius view (`view20`). No automatic zoom-out to show clouds.
- Wind arrows are off by default. Driving mode 🚗, rain alert 🔔 (refresh every 5 min while open), lightning seconds slider.

## Working rules
- Commit + push only when the owner asks (they test on the live link first).
- GitHub repo settings / Pages API are not reachable from the cloud session; the owner changes settings by hand.
