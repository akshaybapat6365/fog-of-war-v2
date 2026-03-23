import { buildIntelligence, enrichSignal, summarizeSignals } from './intelligence.js'

export class TelemetryRuntime {
  constructor(config, { fetchImpl = globalThis.fetch, nowImpl = Date.now } = {}) {
    this.config = config
    this.fetchImpl = fetchImpl
    this.nowImpl = nowImpl
    this.started = false
    this.sequence = 0
    this.startedAt = null
    this.initialReadyAt = null
    this.enabledSourceIds = config.sources.filter((source) => source.enabled !== false).map((source) => source.id)
    this.pendingInitialSources = new Set(this.enabledSourceIds)
    this.sources = new Map(
      config.sources.map((source) => [
        source.id,
        {
          ...source,
          status: source.enabled === false ? 'disabled' : 'idle',
          health: source.enabled === false ? 'disabled' : 'idle',
          lastAttemptAt: null,
          lastSuccessAt: null,
          lastErrorAt: null,
          lastError: null,
          lastDurationMs: null,
          lastRecordCount: 0,
          consecutiveFailures: 0,
          nextPollAt: null,
        },
      ]),
    )
    this.signalStore = new Map()
    this.recentEvents = []
    this.subscribers = new Set()
    this.timers = new Map()
  }

  start() {
    if (this.started) {
      return
    }

    this.started = true
    this.startedAt = new Date(this.nowImpl()).toISOString()
    if (this.pendingInitialSources.size === 0) {
      this.initialReadyAt = this.startedAt
    }
    for (const source of this.sources.values()) {
      if (source.enabled === false) {
        continue
      }
      this.schedule(source.id, 250)
    }
    this.emit('runtime', { status: 'started', sourceCount: this.sources.size })
  }

  stop() {
    this.started = false
    for (const timer of this.timers.values()) {
      clearTimeout(timer)
    }
    this.timers.clear()
    this.emit('runtime', { status: 'stopped' })
  }

  subscribe(listener) {
    this.subscribers.add(listener)
    return () => this.subscribers.delete(listener)
  }

  getSource(sourceId) {
    return this.sources.get(sourceId) ?? null
  }

  getSources() {
    return [...this.sources.values()]
      .map((source) => this.summarizeSource(source))
      .sort((left, right) => left.name.localeCompare(right.name))
  }

  getSignals({ domain = 'all', now = this.nowImpl() } = {}) {
    return [...this.signalStore.values()]
      .map((entry) => hydrateSignal(entry.signal, now))
      .filter((signal) => !signal.expired)
      .filter((signal) => domain === 'all' || signal.domain === domain)
      .sort(sortSignals)
  }

  getRecentEvents() {
    return [...this.recentEvents]
  }

  getReadiness() {
    return {
      started: this.started,
      ready: this.started && this.pendingInitialSources.size === 0,
      startedAt: this.startedAt,
      initialReadyAt: this.initialReadyAt,
      enabledSourceCount: this.enabledSourceIds.length,
      pendingSourceCount: this.pendingInitialSources.size,
      attemptedSourceCount: this.enabledSourceIds.length - this.pendingInitialSources.size,
    }
  }

  snapshot({ now = this.nowImpl() } = {}) {
    const signals = this.getSignals({ now })
    const sources = this.getSources()
    const recentEvents = this.getRecentEvents()
    const intelligence = buildIntelligence({ signals, recentEvents, now })
    const generatedAt = new Date(now).toISOString()
    return {
      generatedAt,
      runtime: this.getReadiness(),
      health: summarizeRuntimeHealth(sources),
      sources,
      signals,
      stats: summarizeSignals(signals, sources, intelligence),
      tempo: intelligence.tempo,
      tempoRail: intelligence.tempoRail,
      watchboard: intelligence.watchboard,
      priorityLadder: intelligence.priorityLadder,
      hotspots: intelligence.hotspots,
      pressureGrid: intelligence.pressureGrid,
      corridors: intelligence.corridors,
      entities: intelligence.entities,
      flashFeed: intelligence.flashFeed,
      deltaGroups: intelligence.deltaGroups,
      activityMatrix: intelligence.activityMatrix,
      selectionContext: signals[0] ?? null,
      recentEvents,
    }
  }

  async pollSource(sourceId, { reason = 'manual' } = {}) {
    const source = this.sources.get(sourceId)
    if (!source) {
      throw new Error(`Unknown source: ${sourceId}`)
    }

    if (source.enabled === false) {
      return this.summarizeSource(source)
    }

    const startedAt = this.nowImpl()
    this.patchSource(sourceId, {
      status: 'polling',
      health: source.lastSuccessAt ? source.health : 'idle',
      lastAttemptAt: new Date(startedAt).toISOString(),
      nextPollAt: null,
    })

    try {
      const response = await this.fetchImpl(source.url, {
        headers: {
          accept: source.accept,
          'user-agent': 'fog-of-war-v2/1.0',
        },
        signal: AbortSignal.timeout(source.requestTimeoutMs ?? 15_000),
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`.trim())
      }

      const rawText = source.format === 'json' ? '' : await response.text()
      const rawPayload = source.format === 'json' ? await response.json() : rawText
      const parsedSignals = source.parse(rawPayload, {
        now: startedAt,
        source,
      })

      const acceptedSignals = parsedSignals
        .filter(Boolean)
        .map((signal) => normalizeSignal(source, signal, startedAt))

      let changedCount = 0
      for (const signal of acceptedSignals) {
        if (this.upsertSignal(signal)) {
          changedCount += 1
        }
      }

      this.pruneSignals()
      const finishedAt = this.nowImpl()
      this.markInitialAttempt(sourceId, finishedAt)
      this.patchSource(sourceId, {
        status: 'healthy',
        health: 'healthy',
        lastSuccessAt: new Date(finishedAt).toISOString(),
        lastErrorAt: null,
        lastError: null,
        lastDurationMs: finishedAt - startedAt,
        lastRecordCount: acceptedSignals.length,
        consecutiveFailures: 0,
        nextPollAt: new Date(finishedAt + source.pollIntervalMs).toISOString(),
      })
      this.emit('source-sync', {
        sourceId,
        reason,
        signalCount: acceptedSignals.length,
        changedCount,
      })
      this.schedule(sourceId, source.pollIntervalMs)
      return this.summarizeSource(this.sources.get(sourceId))
    } catch (error) {
      const finishedAt = this.nowImpl()
      const failures = source.consecutiveFailures + 1
      const nextDelayMs = source.degradedPollIntervalMs ?? source.pollIntervalMs
      this.markInitialAttempt(sourceId, finishedAt)
      const errorMessage = normalizePollError(error)
      this.patchSource(sourceId, {
        status: 'degraded',
        health: failures >= 3 ? 'unhealthy' : 'degraded',
        lastErrorAt: new Date(finishedAt).toISOString(),
        lastError: errorMessage,
        lastDurationMs: finishedAt - startedAt,
        consecutiveFailures: failures,
        nextPollAt: new Date(finishedAt + nextDelayMs).toISOString(),
      })
      this.emit('source-error', {
        sourceId,
        reason,
        error: errorMessage,
      })
      this.schedule(sourceId, nextDelayMs)
      throw error
    }
  }

  markInitialAttempt(sourceId, timestamp) {
    if (!this.pendingInitialSources.has(sourceId)) {
      return
    }

    this.pendingInitialSources.delete(sourceId)
    if (!this.initialReadyAt && this.pendingInitialSources.size === 0) {
      this.initialReadyAt = new Date(timestamp).toISOString()
      this.emit('runtime-ready', this.getReadiness())
    }
  }

  schedule(sourceId, delayMs) {
    if (!this.started) {
      return
    }

    const existing = this.timers.get(sourceId)
    if (existing) {
      clearTimeout(existing)
    }

    const timer = setTimeout(() => {
      this.timers.delete(sourceId)
      void this.pollSource(sourceId, { reason: 'scheduled' }).catch(() => {})
    }, Math.max(0, delayMs))

    this.timers.set(sourceId, timer)
  }

  emit(type, payload) {
    const event = {
      id: ++this.sequence,
      type,
      createdAt: new Date(this.nowImpl()).toISOString(),
      payload,
    }

    this.recentEvents.push(event)
    if (this.recentEvents.length > this.config.replayLimit) {
      this.recentEvents.splice(0, this.recentEvents.length - this.config.replayLimit)
    }

    for (const listener of this.subscribers) {
      listener(event)
    }

    return event
  }

  patchSource(sourceId, patch) {
    const source = this.sources.get(sourceId)
    if (!source) {
      return null
    }

    Object.assign(source, patch)
    const summary = this.summarizeSource(source)
    this.emit('source-state', summary)
    return summary
  }

  summarizeSource(source) {
    const healthReason = classifySourceHealthReason(source)

    return {
      id: source.id,
      name: source.name,
      domain: source.domain,
      kind: source.kind,
      sourceUrl: source.url,
      enabled: source.enabled !== false,
      status: source.status,
      health: source.health,
      pollIntervalMs: source.pollIntervalMs,
      lastAttemptAt: source.lastAttemptAt,
      lastSuccessAt: source.lastSuccessAt,
      lastErrorAt: source.lastErrorAt,
      lastError: source.lastError,
      healthReason,
      lastDurationMs: source.lastDurationMs,
      lastRecordCount: source.lastRecordCount,
      consecutiveFailures: source.consecutiveFailures,
      nextPollAt: source.nextPollAt,
      disabledReason: source.disabledReason ?? null,
      note: source.note ?? null,
    }
  }

  upsertSignal(signal) {
    const existing = this.signalStore.get(signal.id)
    const signature = JSON.stringify(signal)
    if (existing?.signature === signature) {
      return false
    }

    this.signalStore.set(signal.id, { signature, signal })
    this.emit('signal', signal)
    return true
  }

  pruneSignals() {
    const now = this.nowImpl()
    const maxSignals = this.config.cacheLimit
    const expiredIds = []

    for (const [signalId, entry] of this.signalStore.entries()) {
      const expiresAt = Date.parse(entry.signal.expiresAt)
      if (Number.isFinite(expiresAt) && expiresAt < now) {
        expiredIds.push(signalId)
      }
    }

    for (const signalId of expiredIds) {
      this.signalStore.delete(signalId)
    }

    if (this.signalStore.size <= maxSignals) {
      return
    }

    const overflow = [...this.signalStore.values()]
      .sort((left, right) => Date.parse(left.signal.observedAt) - Date.parse(right.signal.observedAt))
      .slice(0, this.signalStore.size - maxSignals)

    for (const entry of overflow) {
      this.signalStore.delete(entry.signal.id)
    }
  }
}

function normalizeSignal(source, signal, now) {
  const normalized = {
    id: signal.id,
    sourceId: source.id,
    sourceName: source.name,
    sourceUrl: source.url,
    sourceKind: source.kind,
    sourceMethod: source.method,
    domain: signal.domain || source.domain,
    signalType: signal.signalType || source.domain,
    headline: signal.headline,
    summary: signal.summary,
    observedAt: signal.observedAt,
    expiresAt: signal.expiresAt,
    freshness: signal.freshness || 'fresh',
    geometry: signal.geometry ?? null,
    precision: signal.precision ?? 'area',
    areaLabel: signal.areaLabel ?? 'Unresolved',
    mapEligible: Boolean(signal.geometry),
    rawReference: signal.rawReference ?? source.url,
    tags: Array.isArray(signal.tags) ? signal.tags : [],
    detail: signal.detail ?? null,
    metrics: signal.metrics ?? null,
  }

  return enrichSignal(source, normalized, now)
}

function hydrateSignal(signal, now) {
  const observedAt = Date.parse(signal.observedAt)
  const expiresAt = Date.parse(signal.expiresAt)
  const ttl = Math.max(1, expiresAt - observedAt)
  const age = Math.max(0, now - observedAt)
  const ratio = age / ttl
  const freshness = signal.freshness || (ratio < 0.33 ? 'fresh' : ratio < 0.72 ? 'aging' : 'stale')

  return {
    ...signal,
    ageMs: age,
    expired: expiresAt <= now,
    freshness,
  }
}

function summarizeRuntimeHealth(sources) {
  const counts = {
    healthy: 0,
    degraded: 0,
    unhealthy: 0,
    disabled: 0,
    idle: 0,
  }

  for (const source of sources) {
    counts[source.health] += 1
  }

  return {
    status: counts.unhealthy > 0 ? 'unhealthy' : counts.degraded > 0 ? 'degraded' : 'healthy',
    counts,
  }
}

function sortSignals(left, right) {
  const severityWeight = {
    critical: 3,
    elevated: 2,
    routine: 1,
  }
  const domainWeight = {
    strike: 5,
    maritime: 4,
    restriction: 3,
    posture: 2,
    air: 1,
  }

  if ((severityWeight[right.severity] || 0) !== (severityWeight[left.severity] || 0)) {
    return (severityWeight[right.severity] || 0) - (severityWeight[left.severity] || 0)
  }

  if ((domainWeight[right.domain] || 0) !== (domainWeight[left.domain] || 0)) {
    return (domainWeight[right.domain] || 0) - (domainWeight[left.domain] || 0)
  }

  return Date.parse(right.observedAt) - Date.parse(left.observedAt)
}

function normalizePollError(error) {
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return 'Request timed out'
  }

  if (error instanceof Error) {
    return error.message
  }

  return String(error)
}

function classifySourceHealthReason(source) {
  if (source.enabled === false) {
    return 'disabled'
  }

  if (!source.lastError) {
    return source.health === 'idle' ? 'warming_up' : source.health
  }

  const normalizedError = source.lastError.toLowerCase()

  if (normalizedError.includes('429') || normalizedError.includes('rate limit')) {
    return 'rate_limited'
  }

  if (normalizedError.includes('timed out') || normalizedError.includes('timeout')) {
    return 'timeout'
  }

  if (normalizedError.includes('403') || normalizedError.includes('forbidden')) {
    return 'forbidden'
  }

  if (normalizedError.includes('401') || normalizedError.includes('unauthorized')) {
    return 'unauthorized'
  }

  if (normalizedError.includes('404') || normalizedError.includes('not found')) {
    return 'not_found'
  }

  if (/http 5\d\d/.test(normalizedError) || normalizedError.includes('server error')) {
    return 'upstream_error'
  }

  return 'fetch_error'
}
