import { formatDomain, formatObserved, formatSeverity, freshnessTone } from '../lib/formatters'

function OperationsBoard({ activeDomain, hotspots, corridors, entities, selectedSignal, onSelectSignal, signals, priorityLadder = [] }) {
  const spotlightSignals = (priorityLadder.length ? priorityLadder : signals)
    .filter((signal) => activeDomain === 'all' || signal.domain === activeDomain)
    .slice(0, 6)
  const visibleEntities = entities.slice(0, 5)
  const pressureGrid = hotspots.slice(0, 5)

  return (
    <aside className="operations-board reveal reveal-3">
      <section className="panel operations-panel">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Mission stack</p>
            <h2>{activeDomain === 'all' ? 'Cross-domain command focus' : `${formatDomain(activeDomain)} command focus`}</h2>
          </div>
          <span className="count-badge">{spotlightSignals.length} in stack</span>
        </div>

        <div className="priority-grid mission-stack-grid">
          {spotlightSignals.map((signal) => (
            <button
              key={signal.id}
              className={`priority-card ${selectedSignal?.id === signal.id ? 'is-active' : ''}`}
              type="button"
              onClick={() => onSelectSignal(signal.id)}
            >
              <div className="flash-topline">
                <span>{signal.actorLabel || signal.sourceName}</span>
                <span className={`severity-pill ${signal.severity}`}>{formatSeverity(signal.severity)}</span>
              </div>
              <strong>{signal.headline}</strong>
              <p>{signal.summary}</p>
              <div className="priority-meta">
                <span>{signal.eventClass}</span>
                <span>{signal.areaLabel}</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="panel hotspot-panel">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Pressure grid</p>
            <h2>Where the theater is tightening</h2>
          </div>
        </div>
        <div className="hotspot-list hotspot-grid">
          {pressureGrid.map((hotspot) => (
            <article className="hotspot-card" key={hotspot.id}>
              <div>
                <strong>{hotspot.name}</strong>
                <p>{hotspot.domains.join(' · ')}</p>
              </div>
              <div className="hotspot-metrics">
                <span>{hotspot.signalCount} active</span>
                <span>{hotspot.criticalCount} critical</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel corridor-panel">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Corridor pressure</p>
            <h2>Chokepoints and lanes</h2>
          </div>
        </div>
        <div className="corridor-list">
          {corridors.map((corridor) => (
            <article className="corridor-card" key={corridor.id}>
              <div>
                <strong>{corridor.name}</strong>
                <p>{corridor.sampleHeadlines[0]}</p>
              </div>
              <div className="corridor-metrics">
                <span>{corridor.signalCount} signals</span>
                <span className={`severity-pill ${corridor.topSeverity}`}>{formatSeverity(corridor.topSeverity)}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel entity-panel">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Air picture</p>
            <h2>Grouped contacts and tails</h2>
          </div>
        </div>
        <div className="entity-list">
          {visibleEntities.map((entity) => (
            <article className="entity-card" key={entity.id}>
              <div>
                <strong>{entity.label}</strong>
                <p>{entity.areaLabel} · {entity.tail.length} points</p>
              </div>
              <div className="entity-metrics">
                <span>{entity.metrics?.altitudeFeet ? `${entity.metrics.altitudeFeet.toLocaleString()} ft` : 'alt n/a'}</span>
                <span>{entity.metrics?.velocityKnots ? `${entity.metrics.velocityKnots} kt` : 'spd n/a'}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel evidence-panel">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Evidence drawer</p>
            <h2>{selectedSignal?.headline || 'Select a signal'}</h2>
          </div>
          <span className={`trace-chip ${selectedSignal ? freshnessTone(selectedSignal.freshness) : ''}`}>
            {selectedSignal?.freshness || 'idle'}
          </span>
        </div>

        <p className="trace-copy">
          {selectedSignal?.summary || 'Choose a signal from the map, delta stream, or mission stack to inspect provenance and operational relevance.'}
        </p>
        <div className="trace-line">
          <span>Event class</span>
          <strong>{selectedSignal?.eventClass || 'Pending'}</strong>
        </div>
        <div className="trace-line">
          <span>Severity</span>
          <strong>{selectedSignal ? formatSeverity(selectedSignal.severity) : 'Pending'}</strong>
        </div>
        <div className="trace-line">
          <span>Actor / source</span>
          <strong>{selectedSignal ? `${selectedSignal.actorLabel} · ${selectedSignal.sourceName}` : 'Pending'}</strong>
        </div>
        <div className="trace-line">
          <span>Area / corridor</span>
          <strong>{selectedSignal ? `${selectedSignal.areaLabel}${selectedSignal.corridorKey ? ` · ${selectedSignal.corridorKey}` : ''}` : 'Pending'}</strong>
        </div>
        <div className="trace-line">
          <span>Observed</span>
          <strong>{selectedSignal ? `${formatObserved(selectedSignal.observedAt)} UTC` : 'Pending'}</strong>
        </div>
        <div className="trace-line">
          <span>Raw reference</span>
          <a href={selectedSignal?.rawReference || '#'} target="_blank" rel="noreferrer">
            {selectedSignal?.rawReference || 'Not available'}
          </a>
        </div>
      </section>
    </aside>
  )
}

export default OperationsBoard
