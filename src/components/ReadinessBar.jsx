import { formatDomain } from '../lib/formatters'

function ReadinessBar({ stats, sources, hotspots, activeDomain }) {
  const sourceCounts = sources.reduce(
    (accumulator, source) => {
      accumulator[source.health] = (accumulator[source.health] || 0) + 1
      return accumulator
    },
    { healthy: 0, degraded: 0, unhealthy: 0, disabled: 0, idle: 0 },
  )

  const blindSpots = sources
    .filter((source) => source.health !== 'healthy')
    .sort((left, right) => {
      const rank = { unhealthy: 0, degraded: 1, idle: 2, disabled: 3 }
      return (rank[left.health] ?? 9) - (rank[right.health] ?? 9)
    })
    .slice(0, 3)

  const readinessCards = [
    {
      label: 'Critical items',
      value: stats?.criticalSignals ?? 0,
      detail: 'High-severity source-backed activity on the board right now.',
    },
    {
      label: 'Air picture',
      value: stats?.airTrackCount ?? 0,
      detail: 'Grouped aircraft entities with short in-memory tails.',
    },
    {
      label: 'Pressure lanes',
      value: stats?.corridorCount ?? 0,
      detail: hotspots?.[0]?.name || 'No dominant hotspot yet.',
    },
    {
      label: 'Mapped sectors',
      value: stats?.mappedSignals ?? 0,
      detail: 'Signals with point or bounded geometry visible on the theater.',
    },
  ]

  return (
    <section className="readiness-bar reveal reveal-1">
      <div className="readiness-head">
        <div>
          <p className="panel-kicker">Theater command strip</p>
          <h2>{activeDomain === 'all' ? 'Cross-domain operational state' : `${formatDomain(activeDomain)} operational state`}</h2>
        </div>
        <div className="source-health-pillbox">
          <span className="health healthy">{sourceCounts.healthy} healthy</span>
          <span className="health degraded">{sourceCounts.degraded + sourceCounts.idle} degraded</span>
          <span className="health disabled">{sourceCounts.unhealthy + sourceCounts.disabled} blocked</span>
        </div>
      </div>

      {blindSpots.length > 0 ? (
        <div className="readiness-alerts" aria-label="Blind spots">
          <span className="readiness-alerts__label">Blind spots</span>
          <div className="readiness-alerts__items">
            {blindSpots.map((source) => (
              <span className={`readiness-alert readiness-alert--${source.health}`} key={source.id}>
                <strong>{source.name}</strong>
                <em>{formatHealthReason(source)}</em>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="readiness-grid">
        {readinessCards.map((card) => (
          <article className="readiness-card" key={card.label}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <p>{card.detail}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

export default ReadinessBar

function formatHealthReason(source) {
  if (source.healthReason === 'rate_limited') {
    return 'rate-limited'
  }

  if (source.healthReason === 'timeout') {
    return 'timed out'
  }

  if (source.healthReason === 'disabled') {
    return source.disabledReason || 'disabled'
  }

  if (source.healthReason === 'warming_up') {
    return 'warming up'
  }

  return source.lastError || source.disabledReason || source.note || source.health
}
