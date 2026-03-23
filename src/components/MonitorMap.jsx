import { useEffect, useMemo, useRef, useState } from 'react'
import Map, { Layer, Marker, NavigationControl, Popup, Source } from 'react-map-gl/maplibre'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { formatObserved, formatSeverity } from '../lib/formatters'
import { theaterMapStyle } from '../lib/mapStyle'

const polygonFillLayer = {
  id: 'theater-polygons-fill',
  type: 'fill',
  paint: {
    'fill-color': [
      'match',
      ['get', 'domain'],
      'maritime', '#ff8c5a',
      'restriction', '#ffd65f',
      'posture', '#8adfff',
      'strike', '#ff5d82',
      '#8c98a7',
    ],
    'fill-opacity': 0.06,
  },
}

const polygonLineLayer = {
  id: 'theater-polygons-line',
  type: 'line',
  paint: {
    'line-color': [
      'match',
      ['get', 'domain'],
      'maritime', '#ff8c5a',
      'restriction', '#ffd65f',
      'posture', '#8adfff',
      'strike', '#ff5d82',
      '#9db5c7',
    ],
    'line-width': 2.2,
    'line-opacity': 0.88,
    'line-dasharray': [2, 2],
  },
}

const tailLayer = {
  id: 'air-tail-lines',
  type: 'line',
  paint: {
    'line-color': '#56d6ff',
    'line-width': 2.4,
    'line-opacity': 0.48,
  },
}

function MonitorMap({ selectedSignal, signals, entities, corridors, hotspots, sources, stats, onSelectSignal }) {
  const mapRef = useRef(null)
  const [popupSignalId, setPopupSignalId] = useState(null)

  const mappedSignals = useMemo(() => signals.filter((signal) => signal.mapEligible), [signals])
  const polygonSignals = mappedSignals.filter((signal) => signal.geometry?.type === 'Polygon')
  const pointSignals = mappedSignals.filter((signal) => signal.geometry?.type === 'Point')
  const popupSignal = mappedSignals.find((signal) => signal.id === popupSignalId) || null
  const focusSignals = mappedSignals.slice(0, 4)

  const polygonData = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: polygonSignals.map((signal) => ({
        type: 'Feature',
        geometry: signal.geometry,
        properties: {
          id: signal.id,
          domain: signal.domain,
          headline: signal.headline,
        },
      })),
    }),
    [polygonSignals],
  )

  const tailData = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: entities
        .filter((entity) => entity.tail?.length >= 2)
        .map((entity) => ({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: entity.tail.map((point) => point.coordinates),
          },
          properties: {
            id: entity.id,
            label: entity.label,
          },
        })),
    }),
    [entities],
  )

  useEffect(() => {
    if (!selectedSignal?.geometry || selectedSignal.geometry.type !== 'Point') {
      return
    }

    mapRef.current?.flyTo({
      center: selectedSignal.geometry.coordinates,
      duration: 1200,
      zoom: 5.4,
      essential: true,
    })
  }, [selectedSignal])

  return (
    <section className="panel map-panel reveal reveal-2">
      <div className="panel-head">
        <div>
          <p className="panel-kicker">Battlespace canvas</p>
          <h2>Live geospatial pressure and movement.</h2>
          <p className="panel-copy">
            Contours mark bounded risk, contacts carry motion tails, and the theater stays readable without flooding the map with dead opaque geometry.
          </p>
        </div>
        <div className="map-caption">
          <span>{stats?.mappedSignals ?? 0} mapped sectors</span>
          <span>{corridors[0]?.name || hotspots[0]?.name || 'Pressure lane pending'}</span>
        </div>
      </div>

      <div className="map-shell">
        <Map
          ref={mapRef}
          initialViewState={{ longitude: 47.5, latitude: 28.7, zoom: 3.5 }}
          mapLib={maplibregl}
          mapStyle={theaterMapStyle}
          attributionControl={false}
          minZoom={2.4}
          maxZoom={8.6}
        >
          <NavigationControl position="top-left" visualizePitch={false} />

          {polygonSignals.length > 0 ? (
            <Source id="theater-polygons" type="geojson" data={polygonData}>
              <Layer {...polygonFillLayer} />
              <Layer {...polygonLineLayer} />
            </Source>
          ) : null}

          {tailData.features.length > 0 ? (
            <Source id="air-tails" type="geojson" data={tailData}>
              <Layer {...tailLayer} />
            </Source>
          ) : null}

          {pointSignals.map((signal) => (
            <Marker
              key={signal.id}
              longitude={signal.geometry.coordinates[0]}
              latitude={signal.geometry.coordinates[1]}
              anchor="center"
            >
              <button
                className={`map-marker domain-${signal.domain} tone-${signal.freshness} ${signal.id === selectedSignal?.id ? 'is-selected' : ''}`}
                type="button"
                onClick={() => {
                  onSelectSignal(signal.id)
                  setPopupSignalId(signal.id)
                }}
                title={signal.headline}
              >
                <span className="marker-core" />
                <span className="marker-pulse" />
              </button>
            </Marker>
          ))}

          {popupSignal?.geometry?.type === 'Point' ? (
            <Popup
              closeButton={false}
              closeOnClick={false}
              latitude={popupSignal.geometry.coordinates[1]}
              longitude={popupSignal.geometry.coordinates[0]}
              offset={18}
              onClose={() => setPopupSignalId(null)}
            >
              <div className="map-popup">
                <span>{popupSignal.sourceName}</span>
                <strong>{popupSignal.headline}</strong>
                <p>{popupSignal.summary}</p>
                <small>{formatSeverity(popupSignal.severity)} · {formatObserved(popupSignal.observedAt)} UTC</small>
              </div>
            </Popup>
          ) : null}
        </Map>

        <div className="map-overlay">
          <div className="overlay-grid" aria-hidden="true" />
          <div className="overlay-scanline" aria-hidden="true" />

          <div className="overlay-legend">
            <span className="legend-chip air">Air</span>
            <span className="legend-chip maritime">Maritime</span>
            <span className="legend-chip restriction">Restriction</span>
            <span className="legend-chip strike">Strike</span>
          </div>

          <div className="overlay-pressure-board">
            {corridors.slice(0, 3).map((corridor) => (
              <div className="pressure-chip" key={corridor.id}>
                <span>{corridor.name}</span>
                <strong>{corridor.signalCount} signals</strong>
              </div>
            ))}
          </div>

          <div className="overlay-status overlay-status-wide">
            <div>
              <span className="status-label">Focus</span>
              <strong>{selectedSignal?.headline || 'Awaiting live signal'}</strong>
              <p>{selectedSignal?.summary || 'The backend is still building the first live snapshot.'}</p>
            </div>
            <div>
              <span className="status-label">Pressure sector</span>
              <strong>{hotspots[0]?.name || 'No dominant hotspot yet'}</strong>
              <p>{hotspots[0] ? `${hotspots[0].signalCount} signals · ${hotspots[0].criticalCount} critical` : 'Hotspots will appear here as the rolling memory fills.'}</p>
            </div>
            <div>
              <span className="status-label">Air picture</span>
              <strong>{stats?.airTrackCount ?? 0} grouped tracks</strong>
              <p>{entities[0] ? `${entities[0].label} · ${entities[0].areaLabel}` : 'Track tails will resolve here once repeated contacts land.'}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="map-footer">
        {focusSignals.map((signal) => (
          <button key={signal.id} className="map-focus-card" type="button" onClick={() => onSelectSignal(signal.id)}>
            <span>{signal.sourceName}</span>
            <strong>{signal.headline}</strong>
            <p>{signal.areaLabel} · {formatSeverity(signal.severity)}</p>
          </button>
        ))}
      </div>

      <div className="map-footer source-footer">
        {sources.slice(0, 5).map((source) => (
          <div key={source.id} className={`source-pill source-${source.health}`}>
            <strong>{source.name}</strong>
            <span>{source.health}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

export default MonitorMap
