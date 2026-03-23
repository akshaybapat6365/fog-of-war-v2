import { formatDomain, formatObserved, formatSeverity, freshnessTone } from '../lib/formatters'

function FlashFeed({ flashFeed, watchboard, selectedSignalId, onSelectSignal }) {
  const deltaStream = flashFeed.slice(0, 10)
  const priorityLadder = watchboard.slice(0, 8)

  return (
    <aside className="flash-feed reveal reveal-2">
      <section className="panel flash-panel">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Live delta stream</p>
            <h2>What changed in the last live sweep</h2>
          </div>
          <span className="count-badge">{deltaStream.length} deltas</span>
        </div>

        <div className="flash-list">
          {deltaStream.map((item) => {
            const isSignal = !String(item.id).startsWith('event:')
            return (
              <button
                key={item.id}
                className={`flash-item ${selectedSignalId === item.id ? 'is-active' : ''}`}
                type="button"
                onClick={() => {
                  if (isSignal) {
                    onSelectSignal(item.id)
                  }
                }}
              >
                <div className="flash-topline">
                  <span>{item.sourceName || item.type || 'Runtime event'}</span>
                  <span className={`severity-pill ${item.severity || 'routine'}`}>{formatSeverity(item.severity || 'routine')}</span>
                </div>
                <strong>{item.headline || item.payload?.headline || item.type || 'Live runtime change'}</strong>
                <p>{formatDomain(item.domain || 'posture')} · {item.areaLabel || item.payload?.areaLabel || 'Theater-wide'}</p>
                <div className="flash-footline">
                  <small className={freshnessTone(item.freshness || 'fresh')}>{formatObserved(item.observedAt || item.createdAt)} UTC</small>
                  <span className="flash-domain-chip">{item.eventClass || item.type || 'delta'}</span>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <section className="panel watch-panel">
        <div className="panel-head compact">
          <div>
            <p className="panel-kicker">Priority ladder</p>
            <h2>Command focus order</h2>
          </div>
          <span className="count-badge">{priorityLadder.length} items</span>
        </div>

        <div className="watch-list">
          {priorityLadder.map((item, index) => (
            <button
              key={item.id}
              className={`watch-item ${selectedSignalId === item.id ? 'is-active' : ''}`}
              type="button"
              onClick={() => onSelectSignal(item.id)}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <div>
                <div className="flash-topline watch-topline">
                  <span>{item.sourceName}</span>
                  <span className={`severity-pill ${item.severity}`}>{formatSeverity(item.severity)}</span>
                </div>
                <strong>{item.headline}</strong>
                <p>{item.areaLabel} · {item.eventClass}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </aside>
  )
}

export default FlashFeed
