import assert from 'node:assert/strict'
import test from 'node:test'
import { createApiServer } from '../../server/index.js'
import {
  parseFaaRestrictions,
  parseMaradPage,
  parseNavareaWarnings,
  parseOpenSky,
} from '../../server/parsers.js'
import { TelemetryRuntime } from '../../server/runtime.js'

test('source parsers normalize OpenSky state vectors into live air contacts', () => {
  const signals = parseOpenSky(
    {
      states: [
        [
          'a4b123',
          'UAE213 ',
          'United Arab Emirates',
          1_742_611_200,
          1_742_611_260,
          55.3644,
          25.2528,
          10668,
          false,
          240,
          123,
          0,
          null,
          11002,
          '2201',
          false,
          0,
          0,
        ],
      ],
    },
    { now: Date.now() },
  )

  assert.equal(signals.length, 1)
  assert.equal(signals[0].domain, 'air')
  assert.equal(signals[0].geometry.type, 'Point')
  assert.equal(signals[0].areaLabel, 'UAE')
})

test('source parsers extract active MARAD advisories from official page text', () => {
  const signals = parseMaradPage(
    `
      <section>
        <h2>Active Advisories</h2>
        <p>2026-004-Persian Gulf, Strait of Hormuz, Gulf of Oman and Arabian Sea Active 03/20/2026 03/31/2026</p>
        <h2>Cancelled Advisories</h2>
      </section>
    `,
    {
      now: Date.now(),
      source: { id: 'marad-advisories', url: 'https://www.maritime.dot.gov/msci-advisories' },
    },
  )

  assert.equal(signals.length, 1)
  assert.equal(signals[0].domain, 'maritime')
  assert.equal(signals[0].areaLabel, 'Strait of Hormuz')
})

test('source parsers extract Middle East FAA restriction sections from the official page index', () => {
  const now = Date.parse('2026-03-22T08:30:00.000Z')
  const signals = parseFaaRestrictions(
    `
      <main>
        <h2>Iran</h2>
        <ul>
          <li>Special Federal Aviation Regulation ( SFAR ) 117 — Prohibition Against Certain Flights in the Tehran Flight Information Region ( FIR ) ( OIIX )</li>
          <li>KICZ NOTAM A0011/24-Security - Tehran Pointer</li>
        </ul>
        <p>Back to top</p>
        <h2>Iraq</h2>
        <ul>
          <li>Special Federal Aviation Regulation (SFAR)77 - Prohibition Against Certain Flights in the Baghdad Flight Information Region (FIR) (ORBB)</li>
          <li>KICZ NOTAM A0013/24 — Security — Baghdad Pointer</li>
        </ul>
        <p>Back to top</p>
        <h2>Persian Gulf and Gulf of Oman</h2>
        <ul>
          <li>KICZ NOTAM A0016/20 — Security — United States of America Advisory for Overwater Airspace Above the Persian Gulf and the Gulf of Oman</li>
          <li>FAA Background Information Regarding U.S. Civil Aviation-Overwater Airspace Above the Persian Gulf and Gulf of Oman</li>
        </ul>
        <p>Back to top</p>
      </main>
    `,
    {
      now,
      source: { id: 'faa-restrictions', url: 'https://www.faa.gov/air_traffic/publications/us_restrictions' },
    },
  )

  assert.equal(signals.length, 3)
  assert.equal(signals[0].signalType, 'airspace-prohibition')
  assert.equal(signals[0].areaLabel, 'Iran')
  assert.equal(signals[2].areaLabel, 'Persian Gulf')
  assert.match(signals[2].detail, /KICZ NOTAM A0016\/20/)
})

test('source parsers extract current NAVAREA IX warnings from the official warning table', () => {
  const signals = parseNavareaWarnings(
    `
      <table>
        <tr><th>S.NO</th><th>REGION/AREA</th><th>DTG</th><th>WARNING #</th><th>DESCRIPTION</th><th>ATTACHMENT</th></tr>
        <tr>
          <td>1</td>
          <td>STRAIT OF HORMUZ</td>
          <td>181500 UTC MAR 26</td>
          <td>100/26</td>
          <td>SHIP INVOLVED IN A SECURITY INCIDENT CAUSING FIRE</td>
          <td>View Document</td>
        </tr>
        <tr>
          <td>2</td>
          <td>CENTRAL GULF/QATAR</td>
          <td>221500 UTC MAR 26</td>
          <td>103/26</td>
          <td>RIGS UNLIT</td>
          <td>View Document</td>
        </tr>
      </table>
      <section>QUICK LINKS</section>
    `,
    {
      now: Date.parse('2026-03-22T08:30:00.000Z'),
      source: { id: 'navarea-ix', url: 'https://hydrography.paknavy.gov.pk/navarea-ix-warnings/' },
    },
  )

  assert.equal(signals.length, 2)
  assert.equal(signals[0].signalType, 'maritime-security-warning')
  assert.equal(signals[0].areaLabel, 'Strait of Hormuz')
  assert.equal(signals[0].observedAt, '2026-03-18T15:00:00.000Z')
  assert.equal(signals[1].areaLabel, 'Qatar')
})

test('api server serves a richer normalized snapshot with derived intelligence structures', async () => {
  const fixedNow = Date.parse('2026-03-22T10:05:00.000Z')
  const atOffset = (minutes) => new Date(fixedNow + minutes * 60_000).toISOString()
  const config = {
    host: '127.0.0.1',
    port: 0,
    vitePort: 4601,
    hmrPort: 4603,
    cacheLimit: 100,
    replayLimit: 12,
    sources: [
      {
        id: 'opensky',
        name: 'OpenSky Regional Air Picture',
        domain: 'air',
        kind: 'raw_telemetry',
        method: 'json',
        format: 'json',
        accept: 'application/json',
        url: 'https://example.test/opensky',
        pollIntervalMs: 60_000,
        enabled: true,
        parse: () => [
          {
            id: 'opensky:a4b123:1742637600',
            domain: 'air',
            signalType: 'air-contact',
            headline: 'UAE213 air contact',
            summary: 'United Arab Emirates • 36,100 ft • 420 kt • airborne',
            observedAt: atOffset(-2),
            expiresAt: atOffset(15),
            geometry: { type: 'Point', coordinates: [55.3644, 25.2528] },
            precision: 'point',
            areaLabel: 'UAE',
            rawReference: 'https://example.test/opensky/1',
            detail: 'UAE213',
            metrics: { altitudeFeet: 36100, velocityKnots: 420 },
          },
          {
            id: 'opensky:a4b123:1742637660',
            domain: 'air',
            signalType: 'air-contact',
            headline: 'UAE213 air contact',
            summary: 'United Arab Emirates • 36,300 ft • 424 kt • airborne',
            observedAt: atOffset(-1),
            expiresAt: atOffset(16),
            geometry: { type: 'Point', coordinates: [55.75, 25.61] },
            precision: 'point',
            areaLabel: 'UAE',
            rawReference: 'https://example.test/opensky/2',
            detail: 'UAE213',
            metrics: { altitudeFeet: 36300, velocityKnots: 424 },
          },
        ],
      },
      {
        id: 'marad-alerts',
        name: 'MARAD MSCI Alerts',
        domain: 'maritime',
        kind: 'official_notice',
        method: 'text',
        format: 'text',
        accept: 'text/plain',
        url: 'https://example.test/marad',
        pollIntervalMs: 60_000,
        enabled: true,
        parse: () => [
          {
            id: 'marad-alerts:security-incident',
            domain: 'maritime',
            signalType: 'maritime-alert',
            headline: 'Security incident near Strait of Hormuz',
            summary: 'Active maritime alert for the Strait of Hormuz after a security incident causing fire.',
            observedAt: atOffset(-3),
            expiresAt: atOffset(24 * 60),
            geometry: {
              type: 'Polygon',
              coordinates: [[[55, 24], [57.6, 24], [57.6, 27.4], [55, 27.4], [55, 24]]],
            },
            precision: 'area',
            areaLabel: 'Strait of Hormuz',
            rawReference: 'https://example.test/marad/1',
          },
        ],
      },
    ],
  }

  const api = createApiServer({
    config,
    nowImpl: () => fixedNow,
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  })

  try {
    await api.listen(0, '127.0.0.1')
    const port = api.server.address().port
    const request = (path, init = {}) =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        ...init,
        headers: {
          connection: 'close',
          ...(init.headers || {}),
        },
      })

    assert.equal(api.runtime.getReadiness().ready, false)

    const firstPoll = await request('/api/sources/opensky/poll', { method: 'POST' })
    const secondPoll = await request('/api/sources/marad-alerts/poll', { method: 'POST' })
    assert.equal(firstPoll.status, 200)
    assert.equal(secondPoll.status, 200)

    const readyResponse = await request('/api/ready')
    assert.equal(readyResponse.status, 200)
    const readyPayload = await readyResponse.json()
    assert.equal(readyPayload.status, 'ready')
    assert.equal(readyPayload.runtime.ready, true)

    const rootResponse = await request('/')
    assert.equal(rootResponse.status, 200)
    const rootPayload = await rootResponse.json()
    assert.equal(rootPayload.service, 'fog-of-war-v2-api')
    assert.equal(rootPayload.endpoints.ready, '/api/ready')

    const snapshotResponse = await request('/api/snapshot')
    assert.equal(snapshotResponse.status, 200)
    const snapshot = await snapshotResponse.json()

    assert.equal(snapshot.runtime.ready, true)
    assert.equal(snapshot.signals.length, 3)
    assert.equal(snapshot.stats.totalSignals, 3)
    assert.equal(snapshot.stats.airTrackCount, 1)
    assert.equal(snapshot.stats.corridorCount, 1)
    assert.ok(snapshot.watchboard.length > 0)
    assert.equal(snapshot.priorityLadder.length, snapshot.watchboard.length)
    assert.equal(snapshot.hotspots[0].name, 'Strait of Hormuz')
    assert.equal(snapshot.pressureGrid[0].name, 'Strait of Hormuz')
    assert.equal(snapshot.entities[0].tail.length, 2)
    assert.ok(snapshot.flashFeed.length > 0)
    assert.equal(snapshot.deltaGroups.length, snapshot.flashFeed.length)
    assert.equal(snapshot.activityMatrix.length, 12)
    assert.equal(snapshot.tempoRail.length, 12)
    assert.equal(snapshot.selectionContext.id, snapshot.signals[0].id)
    assert.ok(snapshot.signals[0].severity)
    assert.ok(snapshot.signals[0].eventClass)
    assert.equal(snapshot.sources.every((source) => source.health === 'healthy'), true)

    const advancedSnapshot = api.runtime.snapshot({ now: fixedNow + 20 * 60_000 })
    assert.equal(advancedSnapshot.signals.length, 1)
    assert.equal(advancedSnapshot.signals[0].domain, 'maritime')
  } finally {
    await api.close()
  }
})

test('runtime backs off degraded lanes and exposes a machine-readable health reason', async () => {
  const fixedNow = Date.parse('2026-03-22T10:05:00.000Z')
  const runtime = new TelemetryRuntime(
    {
      cacheLimit: 10,
      replayLimit: 10,
      sources: [
        {
          id: 'opensky',
          name: 'OpenSky Regional Air Picture',
          domain: 'air',
          kind: 'raw_telemetry',
          method: 'json',
          format: 'json',
          accept: 'application/json',
          url: 'https://example.test/opensky',
          pollIntervalMs: 60_000,
          degradedPollIntervalMs: 600_000,
          enabled: true,
          parse: () => [],
        },
      ],
    },
    {
      nowImpl: () => fixedNow,
      fetchImpl: async () =>
        new Response(null, {
          status: 429,
          statusText: 'Too Many Requests',
        }),
    },
  )

  await assert.rejects(
    runtime.pollSource('opensky'),
    /HTTP 429 Too Many Requests/,
  )

  const source = runtime.getSources()[0]
  assert.equal(source.health, 'degraded')
  assert.equal(source.healthReason, 'rate_limited')
  assert.match(source.lastError, /HTTP 429/)
  assert.equal(source.nextPollAt, new Date(fixedNow + 600_000).toISOString())
})
