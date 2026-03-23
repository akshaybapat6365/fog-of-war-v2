import { formatDomain, formatObserved, freshnessTone } from '../lib/formatters'

function SystemsPane({
  activeDomain,
  selectedSignal,
  signals,
  sources,
  stats,
  onSelectSignal,
}) {
  const degradedSources = sources.filter((source) => source.health !== 'healthy')
  const feedSignals = signals.slice(0, 18)

  return (
    <aside className="systems-pane reveal reveal-3">
      <section className="panel pane-card">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Operational stream</p>
            <h2>{activeDomain === 'all' ? 'Cross-domain feed' : formatDomain(activeDomain)}</h2>
          </div>
          <span className="count-badge">{signals.length} live</span>
        </div>

        <div className="evidence-stack">
          {feedSignals.map((signal) => (
            <button
              key={signal.id}
              className={`evidence-card ${signal.id === selectedSignal?.id ? 'is-active' : ''}`}
              type="button"
              onClick={() => onSelectSignal(signal.id)}
            >
              <div className="evidence-topline">
                <span>{signal.sourceName}</span>
                <span className={`confidence ${freshnessTone(signal.freshness)}`}>{signal.freshness}</span>
              </div>
              <p className="evidence-claim">{signal.headline}</p>
              <p className="evidence-provenance">{signal.summary}</p>
              <div className="evidence-meta">
                <span>{signal.areaLabel}</span>
                <span>{formatObserved(signal.observedAt)} UTC</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="panel pane-card">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Blind spots</p>
            <h2>Source health</h2>
          </div>
          <span className="count-badge">{degradedSources.length} attention</span>
        </div>

        <div className="system-grid">
          {sources.map((source) => (
            <article className={`system-block system-${source.health}`} key={source.id}>
              <span>{source.name}</span>
              <strong>{source.health}</strong>
              <p>{source.disabledReason || source.lastError || source.note}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="panel pane-card trace-card">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Selected signal</p>
            <h2>{selectedSignal?.headline || 'No signal selected'}</h2>
          </div>
          <span className={`trace-chip ${selectedSignal ? freshnessTone(selectedSignal.freshness) : ''}`}>
            {selectedSignal?.freshness || 'idle'}
          </span>
        </div>
        <p className="trace-copy">{selectedSignal?.summary || 'Choose a signal from the stream to inspect provenance and geometry.'}</p>
        <div className="trace-line">
          <span>Area / precision</span>
          <strong>{selectedSignal ? `${selectedSignal.areaLabel} · ${selectedSignal.precision}` : 'Pending'}</strong>
        </div>
        <div className="trace-line">
          <span>Why it is on the board</span>
          <strong>{selectedSignal?.sourceKind || 'No live source yet'}</strong>
        </div>
        <div className="trace-line">
          <span>Raw reference</span>
          <a href={selectedSignal?.rawReference || '#'} target="_blank" rel="noreferrer">
            {selectedSignal?.rawReference || 'Not available'}
          </a>
        </div>
        <div className="trace-line">
          <span>Hotspot board</span>
          <strong>{stats?.topRegions?.map((region) => `${region.name} (${region.count})`).join(' · ') || 'No hotspots yet'}</strong>
        </div>
      </section>
    </aside>
  )
}

export default SystemsPane
