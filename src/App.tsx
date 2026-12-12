import { fetchTrackerJson, pollWhileVisible } from './pollWhileVisible'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { positionLifetime, routes } from './buses'
import type { BusResponse } from './buses'
import MapErrorBoundary from './MapErrorBoundary'
import StopDepartures from './StopDepartures'
import './App.css'

const BusMap = lazy(() => import('./BusMap'))

function withFallback(previous: BusResponse | null, next: BusResponse, now: number): BusResponse {
  if (previous?.status !== 'ok') return next
  const errors = next.status === 'error'
    ? { X19: next.message, X38: next.message }
    : next.snapshot.errors
  if (!errors) return next

  // Also cover a lost connection to the Worker or a restarted cache.
  const retained = previous.snapshot.buses.filter(bus =>
    errors[bus.route] && bus.fetchedAt !== undefined && now - bus.fetchedAt < positionLifetime,
  )
  if (!retained.length) return next
  const snapshot = next.status === 'ok' ? next.snapshot : { ...previous.snapshot, buses: [], errors }
  return {
    status: 'ok',
    snapshot: {
      ...snapshot,
      buses: [...snapshot.buses, ...retained.map(bus => ({ ...bus, lastKnown: true }))],
    },
  }
}

function App() {
  const [result, setResult] = useState<BusResponse | null>(null)
  const [stopId, setStopId] = useState('')
  const departuresRef = useRef<HTMLElement>(null)

  const selectMapStop = useCallback((id: string) => {
    setStopId(id)
    departuresRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  useEffect(() => pollWhileVisible(async signal => {
    let next: BusResponse

    try {
      next = await fetchTrackerJson('/api/buses', signal)
      if (next.status !== 'ok' && next.status !== 'error') {
        throw new Error('Unexpected bus tracker response')
      }
    } catch {
      next = { status: 'error', message: 'Couldn’t reach the bus tracker server.' }
    }

    if (!signal.aborted) {
      const now = Date.now()
      setResult(previous => withFallback(previous, next, now))
    }
  }), [])

  const snapshot = result?.status === 'ok' ? result.snapshot : null
  const buses = snapshot?.buses ?? []
  const retained = buses.filter(bus => bus.lastKnown)
  const expiry = Math.min(...retained.map(bus => (bus.fetchedAt ?? 0) + positionLifetime))

  useEffect(() => {
    if (!Number.isFinite(expiry)) return
    const timer = window.setTimeout(() => {
      const now = Date.now()
      setResult(previous => {
        if (previous?.status !== 'ok') return previous
        const snapshot = previous.snapshot
        const buses = snapshot.buses.filter(bus =>
          !bus.lastKnown || (bus.fetchedAt ?? 0) + positionLifetime > now,
        )
        return { status: 'ok', snapshot: { ...snapshot, buses } }
      })
    }, Math.max(0, expiry - Date.now()))
    return () => window.clearTimeout(timer)
  }, [expiry])

  return (
    <main className="tracker">
      <h1>Winchburgh bus tracker</h1>

      <section className="bus-map" aria-label="Map of buses and bus stops">
        <MapErrorBoundary>
          <Suspense fallback={<p className="map-message" role="status">Loading map…</p>}>
            <BusMap buses={buses} selectedStopId={stopId} onStopSelect={selectMapStop} />
          </Suspense>
          {retained.length > 0 && (
            <p className="position-warning" role="status">
              {[...new Set(retained.map(bus => bus.route))].join(' and ')} · Last known positions
            </p>
          )}
        </MapErrorBoundary>
      </section>

      <StopDepartures ref={departuresRef} stopId={stopId} onChange={setStopId} />

      <div className="routes">
        {result?.status === 'error' && <p role="status">{result.message}</p>}
        {snapshot && routes.map(({ number }) => {
          if (buses.some(bus => bus.route === number)) return null
          const message = snapshot.errors?.[number] ?? (snapshot.source === 'combined'
            ? `No live positions reported for ${number}.`
            : `No ${number} buses reported near Winchburgh.`)
          return <p key={number} role="status">{message}</p>
        })}
      </div>

      <footer>
        {snapshot?.source === 'edinburgh' && 'Live positions from City of Edinburgh Council. '}
        X38 {snapshot?.source === 'combined' && 'positions and '}estimates from{' '}
        <a href="https://www.mcgillsscotlandeast.co.uk/services/MBLB/X38">Midland Bluebird</a>.{' '}
        {snapshot?.source === 'combined' ? 'X19 positions, stops and departures from ' : 'Stops and departures from '}
        <a href="https://bustimes.org/">Bustimes.org</a>.
      </footer>
    </main>
  )
}

export default App
