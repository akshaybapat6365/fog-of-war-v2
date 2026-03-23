const DOMAIN_PRIORITY = {
  strike: 5,
  maritime: 4,
  restriction: 3,
  posture: 2,
  air: 1,
}

const SEVERITY_PRIORITY = {
  critical: 3,
  elevated: 2,
  routine: 1,
}

const CORRIDOR_RULES = [
  ['hormuz', 'Strait of Hormuz'],
  ['persian gulf', 'Persian Gulf'],
  ['gulf of oman', 'Gulf of Oman'],
  ['bab el-mandeb', 'Bab el-Mandeb'],
  ['red sea', 'Red Sea'],
  ['gulf of aden', 'Gulf of Aden'],
  ['arabian sea', 'Arabian Sea'],
]

export function enrichSignal(source, signal, now = Date.now()) {
  const eventClass = classifyEventClass(signal)
  const severity = classifySeverity(signal, eventClass)
  const corridorKey = classifyCorridor(signal)
  const actorLabel = extractActorLabel(signal)
  const trackKey = source.id === 'opensky' ? toOpenSkyTrackKey(signal.id) : null

  return {
    ...signal,
    eventClass,
    severity,
    corridorKey,
    actorLabel,
    trackKey,
    ageBucket: classifyAgeBucket(signal.observedAt, signal.expiresAt, now),
  }
}

export function buildIntelligence({ signals, recentEvents, now = Date.now() }) {
  const watchboard = buildWatchboard(signals)
  const hotspots = buildHotspots(signals)
  const corridors = buildCorridors(signals)
  const entities = buildEntities(signals)
  const flashFeed = buildFlashFeed(signals, recentEvents)
  const activityMatrix = buildActivityMatrix(signals, now)
  const tempo = activityMatrix.map((bucket) => ({
    label: bucket.label,
    total: bucket.total,
    counts: bucket.counts,
  }))

  return {
    watchboard,
    priorityLadder: watchboard,
    hotspots,
    pressureGrid: hotspots,
    corridors,
    entities,
    flashFeed,
    deltaGroups: flashFeed,
    activityMatrix,
    tempoRail: activityMatrix,
    tempo,
  }
}

export function summarizeSignals(signals, sources, intelligence) {
  const domainCounts = {
    air: 0,
    maritime: 0,
    restriction: 0,
    posture: 0,
    strike: 0,
  }
  const regionCounts = new Map()
  let mappedSignals = 0
  let criticalSignals = 0

  for (const signal of signals) {
    domainCounts[signal.domain] = (domainCounts[signal.domain] || 0) + 1
    if (signal.mapEligible) {
      mappedSignals += 1
    }
    if (signal.severity === 'critical') {
      criticalSignals += 1
    }
    regionCounts.set(signal.areaLabel, (regionCounts.get(signal.areaLabel) || 0) + 1)
  }

  return {
    totalSignals: signals.length,
    mappedSignals,
    sourceCount: sources.length,
    healthySources: sources.filter((source) => source.health === 'healthy').length,
    activeDomains: Object.values(domainCounts).filter(Boolean).length,
    criticalSignals,
    corridorCount: intelligence.corridors.length,
    hotspotCount: intelligence.hotspots.length,
    airTrackCount: intelligence.entities.filter((entity) => entity.domain === 'air').length,
    domainCounts,
    topRegions: [...regionCounts.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count })),
  }
}

function buildWatchboard(signals) {
  return [...signals]
    .sort(compareSignals)
    .slice(0, 12)
    .map((signal) => ({
      id: signal.id,
      headline: signal.headline,
      domain: signal.domain,
      areaLabel: signal.areaLabel,
      sourceName: signal.sourceName,
      severity: signal.severity,
      eventClass: signal.eventClass,
      freshness: signal.freshness,
      observedAt: signal.observedAt,
      summary: signal.summary,
      rawReference: signal.rawReference,
    }))
}

function buildHotspots(signals) {
  const groups = new Map()
  for (const signal of signals) {
    const key = signal.areaLabel || 'Unresolved'
    const group = groups.get(key) || {
      id: slug(key),
      name: key,
      signalCount: 0,
      mappedSignals: 0,
      criticalCount: 0,
      domains: new Set(),
      latestObservedAt: signal.observedAt,
      topSeverity: signal.severity,
    }
    group.signalCount += 1
    group.mappedSignals += signal.mapEligible ? 1 : 0
    group.criticalCount += signal.severity === 'critical' ? 1 : 0
    group.domains.add(signal.domain)
    if (Date.parse(signal.observedAt) > Date.parse(group.latestObservedAt)) {
      group.latestObservedAt = signal.observedAt
    }
    if (SEVERITY_PRIORITY[signal.severity] > SEVERITY_PRIORITY[group.topSeverity]) {
      group.topSeverity = signal.severity
    }
    groups.set(key, group)
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      domains: [...group.domains].sort((left, right) => (DOMAIN_PRIORITY[right] || 0) - (DOMAIN_PRIORITY[left] || 0)),
    }))
    .sort((left, right) =>
      (SEVERITY_PRIORITY[right.topSeverity] || 0) - (SEVERITY_PRIORITY[left.topSeverity] || 0) ||
      right.signalCount - left.signalCount ||
      Date.parse(right.latestObservedAt) - Date.parse(left.latestObservedAt),
    )
    .slice(0, 8)
}

function buildCorridors(signals) {
  const groups = new Map()
  for (const signal of signals) {
    if (!signal.corridorKey) {
      continue
    }

    const group = groups.get(signal.corridorKey) || {
      id: slug(signal.corridorKey),
      name: signal.corridorKey,
      signalCount: 0,
      domains: new Set(),
      topSeverity: signal.severity,
      latestObservedAt: signal.observedAt,
      sampleHeadlines: [],
    }
    group.signalCount += 1
    group.domains.add(signal.domain)
    group.topSeverity =
      SEVERITY_PRIORITY[signal.severity] > SEVERITY_PRIORITY[group.topSeverity]
        ? signal.severity
        : group.topSeverity
    group.latestObservedAt =
      Date.parse(signal.observedAt) > Date.parse(group.latestObservedAt)
        ? signal.observedAt
        : group.latestObservedAt
    if (group.sampleHeadlines.length < 3) {
      group.sampleHeadlines.push(signal.headline)
    }
    groups.set(signal.corridorKey, group)
  }

  return [...groups.values()]
    .map((group) => ({ ...group, domains: [...group.domains] }))
    .sort((left, right) =>
      right.signalCount - left.signalCount ||
      Date.parse(right.latestObservedAt) - Date.parse(left.latestObservedAt),
    )
    .slice(0, 6)
}

function buildEntities(signals) {
  const groups = new Map()
  for (const signal of signals) {
    if (signal.domain !== 'air' || !signal.trackKey) {
      continue
    }

    const group = groups.get(signal.trackKey) || {
      id: signal.trackKey,
      domain: 'air',
      label: signal.detail || signal.headline,
      areaLabel: signal.areaLabel,
      latestObservedAt: signal.observedAt,
      sourceName: signal.sourceName,
      metrics: signal.metrics,
      tail: [],
      signalCount: 0,
      severity: signal.severity,
      freshness: signal.freshness,
    }
    group.signalCount += 1
    group.areaLabel = signal.areaLabel
    group.label = signal.detail || signal.headline
    group.latestObservedAt =
      Date.parse(signal.observedAt) > Date.parse(group.latestObservedAt)
        ? signal.observedAt
        : group.latestObservedAt
    group.metrics = signal.metrics || group.metrics
    group.severity =
      SEVERITY_PRIORITY[signal.severity] > SEVERITY_PRIORITY[group.severity]
        ? signal.severity
        : group.severity
    group.freshness = signal.freshness === 'fresh' ? 'fresh' : group.freshness
    if (signal.geometry?.type === 'Point') {
      group.tail.push({
        id: signal.id,
        observedAt: signal.observedAt,
        coordinates: signal.geometry.coordinates,
      })
    }
    groups.set(signal.trackKey, group)
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      tail: group.tail
        .sort((left, right) => Date.parse(right.observedAt) - Date.parse(left.observedAt))
        .slice(0, 8)
        .reverse(),
      geometry: group.tail.at(-1)
        ? { type: 'Point', coordinates: group.tail.at(-1).coordinates }
        : null,
    }))
    .sort((left, right) => Date.parse(right.latestObservedAt) - Date.parse(left.latestObservedAt))
    .slice(0, 18)
}

function buildFlashFeed(signals, recentEvents) {
  const liveSignals = [...signals]
    .sort((left, right) => Date.parse(right.observedAt) - Date.parse(left.observedAt))
    .slice(0, 18)
    .map((signal) => ({
      id: signal.id,
      type: 'signal',
      headline: signal.headline,
      domain: signal.domain,
      severity: signal.severity,
      freshness: signal.freshness,
      sourceName: signal.sourceName,
      areaLabel: signal.areaLabel,
      observedAt: signal.observedAt,
    }))

  const sourceChanges = recentEvents
    .filter((event) => event.type === 'source-error' || event.type === 'source-sync')
    .slice(-8)
    .reverse()
    .map((event) => ({
      id: `event:${event.id}`,
      type: event.type,
      headline:
        event.type === 'source-error'
          ? `${event.payload.sourceId} degraded`
          : `${event.payload.sourceId} synced`,
      domain: 'posture',
      severity: event.type === 'source-error' ? 'critical' : 'routine',
      freshness: 'fresh',
      sourceName: event.payload.sourceId,
      areaLabel: 'Source lane',
      observedAt: event.createdAt,
    }))

  return [...sourceChanges, ...liveSignals]
    .sort((left, right) => Date.parse(right.observedAt) - Date.parse(left.observedAt))
    .slice(0, 20)
}

function buildActivityMatrix(signals, now) {
  const bucketMs = 2 * 60 * 60 * 1000
  const buckets = Array.from({ length: 12 }, (_, index) => {
    const start = now - bucketMs * (11 - index)
    return {
      key: `bucket-${index}`,
      label: new Date(start).toISOString().slice(5, 16).replace('T', ' '),
      start,
      end: start + bucketMs,
      total: 0,
      counts: {
        air: 0,
        maritime: 0,
        restriction: 0,
        posture: 0,
        strike: 0,
      },
      critical: 0,
    }
  })

  for (const signal of signals) {
    const observed = Date.parse(signal.observedAt)
    const bucket = buckets.find((candidate) => observed >= candidate.start && observed < candidate.end)
    if (!bucket) {
      continue
    }
    bucket.total += 1
    bucket.counts[signal.domain] = (bucket.counts[signal.domain] || 0) + 1
    bucket.critical += signal.severity === 'critical' ? 1 : 0
  }

  return buckets.map((bucket) => ({
    ...bucket,
    start: new Date(bucket.start).toISOString(),
    end: new Date(bucket.end).toISOString(),
  }))
}

function classifyEventClass(signal) {
  const haystack = `${signal.signalType} ${signal.headline} ${signal.summary} ${signal.tags?.join(' ') || ''}`.toLowerCase()
  if (haystack.includes('drone') || haystack.includes('uav')) return 'drone'
  if (haystack.includes('missile') || haystack.includes('strike')) return 'missile'
  if (haystack.includes('thermal')) return 'thermal'
  if (haystack.includes('flight') || haystack.includes('air')) return 'air-contact'
  if (haystack.includes('naval') || haystack.includes('ship') || haystack.includes('maritime')) return 'shipping'
  if (haystack.includes('restriction') || haystack.includes('prohibition') || haystack.includes('bulletin')) return 'airspace'
  return signal.domain
}

function classifySeverity(signal, eventClass) {
  const haystack = `${signal.headline} ${signal.summary} ${signal.detail || ''}`.toLowerCase()
  if (
    signal.domain === 'strike' ||
    haystack.includes('fire') ||
    haystack.includes('security incident') ||
    haystack.includes('prohibition') ||
    haystack.includes('missile')
  ) {
    return 'critical'
  }
  if (
    eventClass === 'drone' ||
    eventClass === 'shipping' ||
    signal.domain === 'maritime' ||
    signal.domain === 'restriction'
  ) {
    return 'elevated'
  }
  return 'routine'
}

function classifyCorridor(signal) {
  const haystack = `${signal.areaLabel} ${signal.headline} ${signal.summary}`.toLowerCase()
  for (const [keyword, label] of CORRIDOR_RULES) {
    if (haystack.includes(keyword)) {
      return label
    }
  }
  return null
}

function extractActorLabel(signal) {
  const haystack = `${signal.headline} ${signal.summary} ${signal.detail || ''}`
  if (haystack.includes('CENTCOM') || haystack.includes('USCENTCOM')) return 'USCENTCOM'
  if (haystack.includes('FAA')) return 'FAA'
  if (haystack.includes('EASA')) return 'EASA'
  if (haystack.includes('MARAD')) return 'MARAD'
  if (haystack.includes('NAVAREA')) return 'NAVAREA IX'
  return signal.sourceName
}

function classifyAgeBucket(observedAt, expiresAt, now) {
  const observed = Date.parse(observedAt)
  const expires = Date.parse(expiresAt)
  const ttl = Math.max(1, expires - observed)
  const ratio = Math.max(0, now - observed) / ttl
  if (ratio < 0.25) return 'just-in'
  if (ratio < 0.7) return 'active'
  return 'aging-out'
}

function toOpenSkyTrackKey(signalId) {
  const parts = String(signalId).split(':')
  return parts.length >= 2 ? `${parts[0]}:${parts[1]}` : null
}

function compareSignals(left, right) {
  return (
    (SEVERITY_PRIORITY[right.severity] || 0) - (SEVERITY_PRIORITY[left.severity] || 0) ||
    (DOMAIN_PRIORITY[right.domain] || 0) - (DOMAIN_PRIORITY[left.domain] || 0) ||
    Date.parse(right.observedAt) - Date.parse(left.observedAt)
  )
}

function slug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80)
}
