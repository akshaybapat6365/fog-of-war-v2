import { Suspense, lazy, useMemo, useState } from 'react'
import ActivityMatrix from './components/ActivityMatrix'
import FlashFeed from './components/FlashFeed'
import OperationsBoard from './components/OperationsBoard'
import ReadinessBar from './components/ReadinessBar'
import { useLiveSnapshot } from './hooks/useLiveSnapshot'
import { formatDomain } from './lib/formatters'
import './App.css'
import './styles/map.css'
import './styles/readiness.css'
import './styles/feed.css'
import './styles/operations.css'
import './styles/activity.css'

const DOMAIN_ORDER = ['all', 'maritime', 'restriction', 'posture', 'air', 'strike']
const MonitorMap = lazy(() => import('./components/MonitorMap'))

function App() {
  const { snapshot, loading, error } = useLiveSnapshot()
  const [activeDomain, setActiveDomain] = useState('all')
  const [selectedSignalId, setSelectedSignalId] = useState(null)
  const [activeWindowKey, setActiveWindowKey] = useState(null)

  const tempoRail = snapshot?.tempoRail || snapshot?.activityMatrix || []
  const activeWindow = tempoRail.find((bucket) => bucket.key === activeWindowKey) || null

  const filteredSignals = useMemo(() => {
    let signals = snapshot?.signals || []

    if (activeDomain !== 'all') {
      signals = signals.filter((signal) => signal.domain === activeDomain)
    }

    if (activeWindow) {
      const start = Date.parse(activeWindow.start)
      const end = Date.parse(activeWindow.end)
      signals = signals.filter((signal) => {
        const observed = Date.parse(signal.observedAt)
        return observed >= start && observed < end
      })
    }

    return signals
  }, [snapshot, activeDomain, activeWindow])

  const selectedSignal =
    filteredSignals.find((signal) => signal.id === selectedSignalId) ||
    (snapshot?.signals || []).find((signal) => signal.id === selectedSignalId) ||
    filteredSignals[0] ||
    snapshot?.signals?.[0] ||
    null

  const domains = DOMAIN_ORDER.filter((domain) => {
    if (domain === 'all') {
      return true
    }
    return (snapshot?.stats?.domainCounts?.[domain] || 0) > 0
  })

  const priorityLadder = snapshot?.priorityLadder || snapshot?.watchboard || []
  const deltaGroups = snapshot?.deltaGroups || snapshot?.flashFeed || []
  const pressureGrid = snapshot?.pressureGrid || snapshot?.hotspots || []
  const runtimeStatus = snapshot?.runtime
  const statusTone = error ? 'is-alert' : runtimeStatus?.ready ? 'is-live' : 'is-booting'

  const summaryCards = [
    {
      label: 'Live signals',
      value: snapshot?.stats?.totalSignals ?? '--',
      detail: 'Current source-backed activity still inside the live memory window.',
    },
    {
      label: 'Priority now',
      value: snapshot?.stats?.criticalSignals ?? '--',
      detail: 'High-severity items that should stay visible without hunting the map.',
    },
    {
      label: 'Hot corridor',
      value: snapshot?.corridors?.[0]?.name || '--',
      detail: snapshot?.corridors?.[0]
        ? `${snapshot.corridors[0].signalCount} active signals on the top lane.`
        : 'No dominant pressure lane in the current live window.',
    },
    {
      label: 'Source integrity',
      value: snapshot ? `${snapshot.stats.healthySources}/${snapshot.stats.sourceCount}` : '--',
      detail: 'Healthy lanes over total monitored lanes; blind spots remain visible on purpose.',
    },
  ]

  const statusHeadline = loading
    ? 'Booting command surface…'
    : runtimeStatus?.ready
      ? `Live snapshot ${snapshot?.generatedAt || 'pending'}`
      : 'Backend is still completing the first source sweep.'

  const statusBody = error || (
    runtimeStatus?.ready
      ? 'Map, priority ladder, pressure grid, and tempo rail are reading the same in-memory battlespace model.'
      : `Waiting on ${runtimeStatus?.pendingSourceCount ?? '--'} source lane(s) before localhost is mission-ready.`
  )

  return (
    <div className="app-shell">
      <header className="command-shell reveal reveal-0">
        <div className="command-hero">
          <div className="hero-topline">
            <p className="eyebrow">Fog of War / Battlespace Command Surface</p>
            <span className={`live-chip ${statusTone}`}>
              {error ? 'API alert' : runtimeStatus?.ready ? 'Live now' : 'Booting'}
            </span>
          </div>
          <h1>Theater pressure, lane risk, and posture shifts in one live surface.</h1>
          <p className="intro">
            Real source lanes only. Air contacts, maritime warnings, airspace restrictions,
            official release traffic, and optional thermal detections are fused into one
            command view designed for scanning, not reading card walls.
          </p>
        </div>

        <div className="command-metrics" aria-label="system summary">
          {summaryCards.map((card) => (
            <article className="metric-card" key={card.label}>
              <span>{card.label}</span>
              <strong>{card.value}</strong>
              <p>{card.detail}</p>
            </article>
          ))}
        </div>
      </header>

      <section className="command-strip reveal reveal-1">
        <div className="status-copy">
          <strong>{statusHeadline}</strong>
          <span>{statusBody}</span>
        </div>

        <div className="command-actions">
          <div className="command-mini-grid">
            <div className="mini-stat">
              <span>Dominant area</span>
              <strong>{pressureGrid?.[0]?.name || 'Awaiting live pressure'}</strong>
            </div>
            <div className="mini-stat">
              <span>Top actor lane</span>
              <strong>{priorityLadder?.[0]?.actorLabel || priorityLadder?.[0]?.sourceName || 'Pending'}</strong>
            </div>
          </div>

          <div className="domain-pills" aria-label="domain filters">
            {domains.map((domain) => (
              <button
                key={domain}
                className={`domain-pill ${activeDomain === domain ? 'is-active' : ''}`}
                type="button"
                onClick={() => setActiveDomain(domain)}
              >
                {domain === 'all' ? 'All Domains' : formatDomain(domain)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <ReadinessBar
        activeDomain={activeDomain}
        hotspots={pressureGrid}
        sources={snapshot?.sources || []}
        stats={snapshot?.stats}
      />

      <main className="workspace workspace-ops">
        <FlashFeed
          flashFeed={deltaGroups}
          watchboard={priorityLadder}
          selectedSignalId={selectedSignal?.id}
          onSelectSignal={setSelectedSignalId}
        />

        <Suspense fallback={<section className="panel map-panel map-loading">Loading theater surface…</section>}>
          <MonitorMap
            selectedSignal={selectedSignal}
            signals={filteredSignals}
            entities={snapshot?.entities || []}
            corridors={snapshot?.corridors || []}
            hotspots={pressureGrid}
            sources={snapshot?.sources || []}
            stats={snapshot?.stats}
            onSelectSignal={setSelectedSignalId}
          />
        </Suspense>

        <OperationsBoard
          activeDomain={activeDomain}
          corridors={snapshot?.corridors || []}
          entities={snapshot?.entities || []}
          hotspots={pressureGrid}
          priorityLadder={priorityLadder}
          selectedSignal={selectedSignal}
          signals={filteredSignals}
          onSelectSignal={setSelectedSignalId}
        />
      </main>

      <ActivityMatrix
        activeWindowKey={activeWindowKey}
        activityMatrix={tempoRail}
        onSelectWindow={setActiveWindowKey}
      />
    </div>
  )
}

export default App
