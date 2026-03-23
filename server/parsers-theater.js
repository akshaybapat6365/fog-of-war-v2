import { locateRegion, regionGeometry } from './regions.js'

const FAA_TARGETS = ['Iran', 'Iraq', 'Persian Gulf and Gulf of Oman', 'Syria', 'Yemen']
const NAVAREA_LIMIT = 60
const MONTHS = new Map([
  ['JAN', 0],
  ['JANUARY', 0],
  ['FEB', 1],
  ['FEBRUARY', 1],
  ['MAR', 2],
  ['MARCH', 2],
  ['APR', 3],
  ['APRIL', 3],
  ['MAY', 4],
  ['JUN', 5],
  ['JUNE', 5],
  ['JUL', 6],
  ['JULY', 6],
  ['AUG', 7],
  ['AUGUST', 7],
  ['SEP', 8],
  ['SEPT', 8],
  ['SEPTEMBER', 8],
  ['OCT', 9],
  ['OCTOBER', 9],
  ['NOV', 10],
  ['NOVEMBER', 10],
  ['DEC', 11],
  ['DECEMBER', 11],
])

export function parseFaaRestrictions(html, { source, now }) {
  const lines = htmlToLines(html)
  return FAA_TARGETS.map((heading) => toFaaSignal(lines, heading, source, now)).filter(Boolean)
}

export function parseNavareaWarnings(html, { source, now }) {
  const rows = [...String(html).matchAll(/<tr\b[\s\S]*?<\/tr>/gi)]
  if (rows.length === 0) {
    return []
  }

  const items = []
  for (const row of rows) {
    const cells = [...row[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)]
      .map((match) => compact(decodeEntities(match[1].replace(/<[^>]+>/g, ' '))))
      .filter(Boolean)

    if (cells.length < 5 || cells[0] === 'S.NO') {
      continue
    }

    const [serial, areaText, dtg, warningNumber, descriptionText] = cells
    if (!/^\d+$/.test(serial) || !/^\d{2,3}\/\d{2,4}$/.test(warningNumber)) {
      continue
    }

    const description = compact(descriptionText)
    const observedAt = parseNavareaDtg(dtg, now)
    const region = locateRegion(`${areaText} ${description}`)
    const areaLabel = region?.name ?? compact(areaText)

    items.push({
      id: `${source.id}:${warningNumber}:${serial}`,
      domain: 'maritime',
      signalType: classifyNavarea(description),
      headline: `NAVAREA IX ${warningNumber} - ${description}`,
      summary: `Official NAVAREA IX warning for ${areaLabel}. ${description}.`,
      observedAt,
      expiresAt: addHours(new Date(now), 18).toISOString(),
      geometry: regionGeometry(region),
      precision: region?.precision ?? 'area',
      areaLabel,
      rawReference: source.url,
      tags: ['NAVAREA IX', warningNumber, areaLabel],
      detail: `${compact(areaText)} • ${dtg}`,
    })
  }

  return items.slice(0, NAVAREA_LIMIT)
}

function toFaaSignal(lines, heading, source, now) {
  const start = lines.findIndex((line) => line === heading)
  if (start === -1) {
    return null
  }

  const documents = []
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (line === 'Back to top') {
      break
    }
    documents.push(line)
  }

  const region = locateRegion(heading)
  if (!region || documents.length === 0) {
    return null
  }

  return {
    id: `${source.id}:${slug(heading)}`,
    domain: 'restriction',
    signalType: classifyFaaDocuments(documents),
    headline: `FAA restriction inventory - ${heading}`,
    summary: `Current FAA restrictions index for ${heading}. ${documents.slice(0, 2).join(' | ')}`,
    observedAt: new Date(now).toISOString(),
    expiresAt: addDays(new Date(now), 7).toISOString(),
    geometry: regionGeometry(region),
    precision: region.precision,
    areaLabel: region.name,
    rawReference: `${source.url}#${slug(heading)}`,
    tags: ['FAA', 'KICZ', heading],
    detail: documents.join(' • '),
  }
}

function classifyFaaDocuments(documents) {
  const haystack = documents.join(' ').toLowerCase()
  if (haystack.includes('prohibition')) return 'airspace-prohibition'
  if (haystack.includes('routing')) return 'routing-restriction'
  return 'airspace-advisory'
}

function classifyNavarea(text) {
  const haystack = text.toLowerCase()
  if (haystack.includes('security incident') || haystack.includes('fire')) return 'maritime-security-warning'
  if (haystack.includes('restricted area') || haystack.includes('safety zones')) return 'restricted-area'
  if (haystack.includes('sar operation')) return 'search-and-rescue'
  return 'navigational-warning'
}

function parseNavareaDtg(text, now) {
  const match = compact(text).match(/^(\d{2})(\d{2})(\d{2})\s+UTC\s+([A-Z]+)\s+(\d{2,4})$/)
  if (!match) {
    return new Date(now).toISOString()
  }

  const [, day, hours, minutes, monthName, yearText] = match
  const month = MONTHS.get(monthName)
  const rawYear = Number(yearText)
  const year = yearText.length === 2 ? 2000 + rawYear : rawYear
  if (!Number.isFinite(month) || !Number.isFinite(year)) {
    return new Date(now).toISOString()
  }

  const parsed = new Date(Date.UTC(year, month, Number(day), Number(hours), Number(minutes), 0))
  return Number.isNaN(parsed.getTime()) ? new Date(now).toISOString() : parsed.toISOString()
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

function compact(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
}

function slug(value) {
  return compact(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80)
}

function addHours(date, hours) {
  return new Date(date.getTime() + hours * 60 * 60_000)
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 24 * 60 * 60_000)
}
