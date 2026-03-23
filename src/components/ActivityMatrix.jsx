import { formatDomain } from '../lib/formatters'

const DOMAIN_ORDER = ['maritime', 'restriction', 'posture', 'air', 'strike']

function ActivityMatrix({ activityMatrix, activeWindowKey, onSelectWindow }) {
  return (
    <section className="panel activity-matrix reveal reveal-4">
      <div className="panel-head compact">
        <div>
          <p className="panel-kicker">Operational tempo rail</p>
          <h2>Rolling 24-hour activity by domain</h2>
          <p className="panel-copy">
            Real observed timestamps only. Click a bucket to narrow the command surface to that period.
          </p>
        </div>
      </div>

      <div className="matrix-domain-legend">
        {DOMAIN_ORDER.map((domain) => (
          <span className={`domain-dot ${domain}`} key={domain}>{formatDomain(domain)}</span>
        ))}
      </div>

      <div className="matrix-grid" role="list">
        {activityMatrix.map((bucket) => (
          <button
            key={bucket.key}
            className={`matrix-bucket ${activeWindowKey === bucket.key ? 'is-active' : ''}`}
            type="button"
            onClick={() => onSelectWindow(activeWindowKey === bucket.key ? null : bucket.key)}
          >
            <div className="bucket-topline">
              <span>{bucket.label}</span>
              <strong>{bucket.total}</strong>
            </div>

            <div className="bucket-rail" aria-hidden="true">
              {DOMAIN_ORDER.map((domain) => (
                <span
                  key={domain}
                  className={`stack-segment ${domain}`}
                  style={{ ['--segment-size']: bucket.total ? `${(bucket.counts[domain] / bucket.total) * 100}%` : '0%' }}
                />
              ))}
            </div>

            <div className="bucket-domain-split">
              {DOMAIN_ORDER.map((domain) => (
                <span key={domain}>{bucket.counts[domain]}</span>
              ))}
            </div>

            <div className="bucket-footer">
              <span>{bucket.critical} critical</span>
              <span>{bucket.total ? 'active bucket' : 'quiet bucket'}</span>
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}

export default ActivityMatrix
