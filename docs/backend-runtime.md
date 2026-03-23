# Backend Runtime

Ports:
- Frontend dev server: `4601`
- Backend API: `4602`
- Vite HMR: `4603`

API surface:
- `GET /`
- `GET /api/health`
- `GET /api/ready`
- `GET /api/snapshot`
- `GET /api/sources`
- `GET /api/signals?domain=air|maritime|restriction|posture|strike`
- `POST /api/sources/:id/poll`
- `GET /events` for SSE

Runtime rules:
- In-memory only
- No database
- No fabricated incidents
- Expired signals are pruned
- Disabled keyed lanes stay visible in source health
- Rolling recent memory is used to derive watchboard, hotspots, flash feed, and short air-track tails

Source lanes:
- OpenSky regional state vectors
- MARAD MSCI alerts
- MARAD MSCI advisories
- NAVAREA IX warnings
- EASA conflict-zone bulletins
- FAA restrictions and notices for monitored theater airspace
- CENTCOM press releases by default
- DVIDS USCENTCOM search when `DVIDS_API_KEY` is present
- NASA FIRMS when `FIRMS_MAP_KEY` is present

Snapshot contract:
- `generatedAt`
- `runtime`
- `health`
- `sources`
- `signals`
- `stats`
- `tempo`
- `watchboard`
- `hotspots`
- `corridors`
- `entities`
- `flashFeed`
- `activityMatrix`
- `recentEvents`

Signal fields:
- `id`
- `sourceId`, `sourceName`, `sourceUrl`, `sourceKind`, `sourceMethod`
- `domain`, `signalType`, `eventClass`, `severity`
- `headline`, `summary`
- `observedAt`, `expiresAt`, `freshness`, `ageBucket`
- `geometry`, `precision`, `areaLabel`, `mapEligible`
- `corridorKey`, `actorLabel`, `trackKey`
- `rawReference`, `tags`, `detail`, `metrics`

Local stack management:
- `npm run local:start`
- `npm run local:status`
- `npm run local:logs`
- `npm run local:stop`
