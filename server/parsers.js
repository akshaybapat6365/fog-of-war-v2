import { locatePoint, locateRegion, regionGeometry } from './regions.js'

export { parseFaaRestrictions, parseNavareaWarnings } from './parsers-theater.js'

export function parseOpenSky(payload, { now }) {
  const states = Array.isArray(payload?.states) ? payload.states : []
  return states
    .map((state) => toOpenSkySignal(state, now))
    .filter(Boolean)
    .slice(0, 90)
}

export function parseMaradPage(html, { source, now }) {
  const text = htmlToText(html)
  const statusTitle = source.id === 'marad-alerts' ? 'Active Alerts' : 'Active Advisories'
  const endTitle = source.id === 'marad-alerts' ? 'Cancelled Alerts' : 'Cancelled Advisories'
  const section = sliceBetween(text, statusTitle, endTitle)
  const items = [...section.matchAll(/(20\d{2}-\d{3,4}[A-Z]?-.*?)\s+(Active|Suspended|Cancelled)\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})/g)]

  return items.map((match, index) => {
    const title = compact(match[1])
    const status = match[2]
    const effectiveDate = parseDate(match[3], now)
    const expiresAt = parseDate(match[4], now)
    const region = locateRegion(title)
    return {
      id: `${source.id}:${slug(title)}:${index}`,
      domain: 'maritime',
      signalType: source.id === 'marad-alerts' ? 'maritime-alert' : 'maritime-advisory',
      headline: title,
      summary: `${status} MARAD ${source.id === 'marad-alerts' ? 'alert' : 'advisory'} for ${region?.name ?? 'regional waters'}.`,
      observedAt: effectiveDate.toISOString(),
      expiresAt: expiresAt.toISOString(),
      geometry: regionGeometry(region),
      precision: region?.precision ?? 'area',
      areaLabel: region?.name ?? 'Arabian Sea approaches',
      rawReference: source.url,
      tags: ['MARAD', status],
      detail: status,
    }
  })
}

export function parseEasaList(html, { source, now }) {
  const lines = htmlToLines(html)
  const statuses = new Set(['Active', 'Suspended', 'Withdrawn'])
  const items = []

  for (let index = 0; index < lines.length; index += 1) {
    if (!isSlashDate(lines[index])) {
      continue
    }

    const issueDate = lines[index]
    const revisionDate = lines[index + 1] || 'N/A'
    const validUntil = lines[index + 2] || 'N/A'
    const subject = compact(lines[index + 3] || '')
    const czibId = lines[index + 4]
    const status = lines[index + 5]

    if (!statuses.has(status) || !/^(\d{4}-\d{2}|CZIB)/.test(czibId || '')) {
      continue
    }

    const region = locateRegion(subject)
    if (!region) {
      continue
    }

    items.push({
      id: `${source.id}:${czibId}`,
      domain: 'restriction',
      signalType: 'airspace-bulletin',
      headline: subject,
      summary: `${status} EASA conflict zone bulletin ${czibId}.`,
      observedAt: parseDate(issueDate, now).toISOString(),
      expiresAt: parseOptionalDate(validUntil) ?? addDays(parseDate(issueDate, now), 30).toISOString(),
      geometry: regionGeometry(region),
      precision: region.precision,
      areaLabel: region.name,
      rawReference: source.url,
      tags: ['EASA', czibId, status],
      detail: revisionDate === 'N/A' ? null : `Revision ${revisionDate}`,
    })
  }

  return items
}

export function parseCentcomPress(html, { source, now }) {
  const lines = htmlToLines(html)
  const start = lines.findIndex((line) => line === 'Public Releases')
  if (start === -1) {
    return []
  }

  const items = []
  for (let index = start + 1; index < lines.length - 1; index += 1) {
    const line = lines[index]
    if (!looksLikeCentcomDate(line)) {
      continue
    }

    const headline = compact(lines[index + 1] || '')
    const region = locateRegion(headline)
    if (!headline || !region) {
      continue
    }

    const observedAt = tryParseNaturalDate(line, now)
    items.push({
      id: `${source.id}:${slug(headline)}:${index}`,
      domain: 'posture',
      signalType: classifyRelease(headline),
      headline,
      summary: `Official CENTCOM public release tied to ${region.name}.`,
      observedAt,
      expiresAt: addDays(new Date(observedAt), 10).toISOString(),
      geometry: regionGeometry(region),
      precision: region.precision,
      areaLabel: region.name,
      rawReference: source.url,
      tags: ['CENTCOM', 'official-release'],
    })
  }

  return items.slice(0, 20)
}

export function parseDvids(payload, { source, now }) {
  const results = Array.isArray(payload?.results)
    ? payload.results
    : Array.isArray(payload?.items)
      ? payload.items
      : []

  return results
    .map((item) => {
      const contextText = [item.title, item.country, item.city, item.keywords].filter(Boolean).join(' ')
      const region = locateRegion(contextText)
      if (!region) {
        return null
      }

      const observedAt = tryParseNaturalDate(item.date_published || item.publishdate || item.date, now)
      return {
        id: `${source.id}:${item.id || slug(item.title)}`,
        domain: 'posture',
        signalType: classifyRelease(item.title || ''),
        headline: compact(item.title || 'USCENTCOM update'),
        summary: compact(item.description || item.summary || `${item.unit_name || 'USCENTCOM'} public release.`),
        observedAt,
        expiresAt: addDays(new Date(observedAt), 10).toISOString(),
        geometry: regionGeometry(region),
        precision: region.precision,
        areaLabel: region.name,
        rawReference: item.url || source.url,
        tags: compact(item.keywords || '').split(',').map((tag) => tag.trim()).filter(Boolean),
        detail: item.unit_name || 'USCENTCOM',
      }
    })
    .filter(Boolean)
}

export function parseFirmsCsv(csvText, { source, now }) {
  const rows = parseCsv(csvText)
  return rows
    .map((row, index) => {
      const longitude = Number(row.longitude)
      const latitude = Number(row.latitude)
      const region = locatePoint(longitude, latitude)
      if (!region) {
        return null
      }

      const observedAt = parseDateTime(row.acq_date, row.acq_time, now)
      return {
        id: `${source.id}:${row.latitude}:${row.longitude}:${row.acq_date}:${row.acq_time}:${index}`,
        domain: 'strike',
        signalType: 'thermal-detection',
        headline: `Thermal anomaly near ${region.name}`,
        summary: `NASA FIRMS ${row.instrument || row.satellite || 'sensor'} detection, confidence ${row.confidence || 'n/a'}.`,
        observedAt,
        expiresAt: addHours(new Date(observedAt), 8).toISOString(),
        geometry: {
          type: 'Point',
          coordinates: [longitude, latitude],
        },
        precision: 'point',
        areaLabel: region.name,
        rawReference: source.url,
        tags: ['FIRMS', row.instrument, row.confidence].filter(Boolean),
        metrics: {
          frp: row.frp ? Number(row.frp) : null,
          brightness: row.bright_ti4 ? Number(row.bright_ti4) : null,
        },
      }
    })
    .filter(Boolean)
}

function toOpenSkySignal(state, now) {
  const [
    icao24,
    callsign,
    originCountry,
    ,
    lastContact,
    longitude,
    latitude,
    baroAltitude,
    onGround,
    velocity,
    trueTrack,
    verticalRate,
    ,
    geoAltitude,
    squawk,
    spi,
    positionSource,
    category,
  ] = state

  const lon = Number(longitude)
  const lat = Number(latitude)
  const region = locatePoint(lon, lat)
  if (!region) {
    return null
  }

  const observedAt = new Date((lastContact || Math.floor(now / 1000)) * 1000).toISOString()
  const primaryAltitude = Number(geoAltitude ?? baroAltitude)

  return {
    id: `opensky:${icao24}:${lastContact || 'current'}`,
    domain: 'air',
    signalType: 'air-contact',
    headline: `${compact(callsign) || icao24.toUpperCase()} air contact`,
    summary: [
      compact(originCountry) || 'Unknown origin',
      Number.isFinite(primaryAltitude) ? `${Math.round(primaryAltitude * 3.28084).toLocaleString()} ft` : 'altitude unavailable',
      Number.isFinite(velocity) ? `${Math.round(velocity * 1.94384)} kt` : 'speed unavailable',
      onGround ? 'on ground' : 'airborne',
    ].join(' • '),
    observedAt,
    expiresAt: addMinutes(new Date(observedAt), 18).toISOString(),
    geometry: {
      type: 'Point',
      coordinates: [lon, lat],
    },
    precision: 'point',
    areaLabel: region.name,
    rawReference: 'https://opensky-network.org/api/states/all',
    tags: [
      originCountry,
      onGround ? 'ground' : 'airborne',
      squawk || null,
      spi ? 'spi' : null,
      typeof category === 'number' ? `category-${category}` : null,
    ].filter(Boolean),
    detail: compact(callsign) || icao24,
    metrics: {
      altitudeFeet: Number.isFinite(primaryAltitude) ? Math.round(primaryAltitude * 3.28084) : null,
      velocityKnots: Number.isFinite(velocity) ? Math.round(velocity * 1.94384) : null,
      heading: Number.isFinite(trueTrack) ? Math.round(trueTrack) : null,
      verticalRateFpm: Number.isFinite(verticalRate) ? Math.round(verticalRate * 196.85) : null,
      positionSource,
    },
  }
}

function classifyRelease(text) {
  const haystack = text.toLowerCase()
  if (haystack.includes('drone') || haystack.includes('uav')) return 'drone-activity'
  if (haystack.includes('missile') || haystack.includes('strike')) return 'strike-update'
  if (haystack.includes('naval') || haystack.includes('maritime') || haystack.includes('ship')) return 'naval-posture'
  if (haystack.includes('air') || haystack.includes('flight')) return 'air-posture'
  return 'official-release'
}

function htmlToText(html) {
  return htmlToLines(html).join('\n')
}

function htmlToLines(html) {
  return decodeEntities(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<\/(p|div|li|tr|h\d|section|article|td)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+\n/g, '\n')
      .replace(/\n\s+/g, '\n'),
  )
    .split('\n')
    .map((line) => compact(line))
    .filter(Boolean)
}

function decodeEntities(text) {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ndash;/g, '-')
    .replace(/&mdash;/g, '-')
}

function sliceBetween(text, startLabel, endLabel) {
  const start = text.indexOf(startLabel)
  const end = endLabel ? text.indexOf(endLabel, Math.max(0, start + startLabel.length)) : -1
  if (start === -1) {
    return text
  }
  if (end === -1) {
    return text.slice(start)
  }
  return text.slice(start, end)
}

function compact(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseDate(text, now) {
  const [month, day, year] = String(text).split('/')
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 0, 0, 0))
  if (Number.isNaN(parsed.getTime())) {
    return new Date(now)
  }
  return parsed
}

function parseOptionalDate(text) {
  if (!text || text === 'N/A') {
    return null
  }
  return parseDate(text, Date.now()).toISOString()
}

function tryParseNaturalDate(text, now) {
  const parsed = Date.parse(String(text))
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date(now).toISOString()
}

function parseDateTime(dateText, timeText, now) {
  const base = parseDate(dateText, now)
  const raw = String(timeText || '').padStart(4, '0')
  const hours = Number(raw.slice(0, 2))
  const minutes = Number(raw.slice(2, 4))
  base.setUTCHours(hours, minutes, 0, 0)
  return base.toISOString()
}

function parseCsv(text) {
  const lines = String(text).trim().split(/\r?\n/)
  if (lines.length < 2) {
    return []
  }

  const headers = splitCsvLine(lines[0])
  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line)
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']))
  })
}

function splitCsvLine(line) {
  const values = []
  let current = ''
  let quoted = false

  for (const char of line) {
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (char === ',' && !quoted) {
      values.push(current)
      current = ''
      continue
    }
    current += char
  }

  values.push(current)
  return values.map((value) => value.trim())
}

function slug(value) {
  return compact(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80)
}

function isSlashDate(text) {
  return /^\d{2}\/\d{2}\/\d{4}$/.test(text)
}

function looksLikeCentcomDate(text) {
  return /^[A-Z][a-z]{2,8}\.? \d{1,2}, \d{4}$/.test(text)
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60_000)
}

function addHours(date, hours) {
  return new Date(date.getTime() + hours * 60 * 60_000)
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 24 * 60 * 60_000)
}
