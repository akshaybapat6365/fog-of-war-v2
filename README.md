# Fog of War V2

This version is a live battlespace monitor, not a fake incident simulator. The board is driven by current official/public feeds and raw telemetry only:

- OpenSky regional state vectors
- MARAD MSCI alerts and advisories
- NAVAREA IX maritime warnings
- EASA conflict-zone bulletins
- FAA prohibitions, restrictions, and notices for the theater
- CENTCOM press releases by default
- DVIDS USCENTCOM search when `DVIDS_API_KEY` is configured
- NASA FIRMS when `FIRMS_MAP_KEY` is configured

## Demo

There is no hosted public demo. Run it locally:

```bash
npm install
npm run local:start
```

Then open:

- UI: `http://127.0.0.1:4601`
- API: `http://127.0.0.1:4602`
- readiness: `http://127.0.0.1:4602/api/ready`

The app is considered ready only when the UI is reachable and `/api/ready` returns `200`.

## Run

```bash
npm install
npm run local:start
```

Open `http://127.0.0.1:4601`.

Backend API is on `http://127.0.0.1:4602`.
Readiness is on `http://127.0.0.1:4602/api/ready`.

Use `npm run dev` only when you want foreground UI/API logs for active development.

## Screenshots and Visual Checks

- Browser verification runs through Playwright with `npm run test:e2e`
- Local runtime screenshots and test artifacts are intentionally ignored from git
- The repo does not ship secrets, local `.env` files, or runtime logs

If you want fresh screenshots for the README or releases, generate them locally after `npm run local:start`.

## Env

Copy `.env.example` to `.env` if you want optional lanes:

- `DVIDS_API_KEY` for machine-readable USCENTCOM release ingest
- `FIRMS_MAP_KEY` for NASA FIRMS thermal detections
- `FIRMS_AREA` to override the FIRMS bbox

Without those keys, the app still runs and shows the disabled lane honestly in source health.

## Commands

```bash
npm run local:start
npm run local:status
npm run local:logs
npm run local:stop
npm run dev
npm run lint
npm test
npm run build
npm run test:e2e
```

## Workstation surfaces

- `Readiness board`: critical count, air tracks, corridor pressure, source health
- `Alert wall`: latest live deltas and source degradation/sync events
- `Theater surface`: live points, area geometry, and short air-track tails
- `Operations board`: hotspots, corridors, grouped air tracks, evidence drawer
- `Activity matrix`: rolling 24-hour buckets with click-to-filter time windows

## Architecture

- `server/index.js`: local Node API + SSE stream
- `server/runtime.js`: in-memory poller, cache, freshness, source health, snapshot assembly
- `server/intelligence.js`: derived watchboard, hotspots, corridors, grouped entities, flash feed, activity matrix
- `server/sources.js`: live source catalog and optional keyed lanes
- `server/parsers.js`: source-specific normalization for telemetry, maritime warnings, and airspace restrictions
- `server/regions.js`: theater geocoding and area geometry
- `src/App.jsx`: shell, time/domain filtering, and workstation orchestration
- `src/components/MonitorMap.jsx`: interactive MapLibre surface with point, polygon, and air-tail layers
- `src/components/FlashFeed.jsx`: alert wall and watchboard
- `src/components/OperationsBoard.jsx`: hotspots, corridors, grouped tracks, evidence drawer
- `src/components/ActivityMatrix.jsx`: rolling time buckets

## Data honesty rules

- No fabricated incidents
- No confidence theater
- No fake ship tracking
- No fake carrier or submarine positions
- No random point placement for unresolved items
- Disabled or degraded sources stay visible as gaps

## Local readiness contract

- `npm run local:start` backgrounds the API and UI, waits for localhost readiness, and writes runtime metadata into `.runtime/`
- `npm run local:status` returns non-zero unless both the UI root and `/api/ready` are healthy
- `npm run local:logs` prints the current API/UI log tails from `.runtime/logs/`
- `npm run local:stop` terminates both local processes and clears the tracked runtime state

## License

[MIT](./LICENSE)
