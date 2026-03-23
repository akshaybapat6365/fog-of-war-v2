import { formatObserved, formatDomain } from '../lib/formatters'

const DOMAIN_COLORS = {
  air: 'var(--cyan)',
  maritime: 'var(--ember)',
  restriction: 'var(--amber)',
  posture: 'var(--ice)',
  strike: 'var(--crimson)',
}

function TempoRibbon({ selectedSignal, tempo }) {
  const maxTotal = Math.max(1, ...tempo.map((bucket) => bucket.total))
  const domains = ['maritime', 'restriction', 'posture', 'air', 'strike']

  return (
    <footer className="tempo-ribbon reveal reveal-4">
      <div className="tempo-ledger">
        <p className="panel-kicker">Tempo ribbon</p>
        <h2>Recent operational pulse</h2>
        <p>
          Buckets are derived from real observed timestamps already on the
          board. No synthetic replay, no invented escalation curve.
        </p>
      </div>

      <div className="tempo-summary">
        <span className="tempo-label">Current selection</span>
        <strong>{selectedSignal?.sourceName || 'Awaiting live source'}</strong>
        <p>{selectedSignal ? `${formatDomain(selectedSignal.domain)} · ${formatObserved(selectedSignal.observedAt)} UTC` : 'The first valid signal will land here.'}</p>
      </div>

      <div className="tempo-lanes">
        {domains.map((domain) => (
          <div className="tempo-lane" key={domain}>
            <span>{formatDomain(domain)}</span>
            <div className="tempo-spark" aria-label={`${domain} tempo`}>
              {tempo.map((bucket, index) => (
                <div
                  key={`${domain}-${bucket.label}`}
                  className="spark-column"
                  style={{
                    ['--height']: `${(bucket.total / maxTotal) * 100}%`,
                    ['--domain-height']: `${((bucket.counts[domain] || 0) / maxTotal) * 100}%`,
                    ['--spark-color']: DOMAIN_COLORS[domain],
                    ['--delay']: `${index * 55}ms`,
                  }}
                  title={`${bucket.label} · ${bucket.counts[domain] || 0} ${domain}`}
                >
                  <span className="spark-bar spark-total" />
                  <span className="spark-bar spark-domain" />
                  <small>{bucket.label.slice(5)}</small>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </footer>
  )
}

export default TempoRibbon
