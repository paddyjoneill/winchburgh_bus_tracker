import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { refreshInterval, routes } from './buses'
import type { BusPosition, BusResponse } from './buses'
import StopDepartures from './StopDepartures'
import './App.css'

const BusMap = lazy(() => import('./BusMap'))

const sampleBuses: BusPosition[] = [
  { id: 'sample-1', route: 'X38', name: 'Sample X38', destination: 'Falkirk', latitude: 55.97612, longitude: -3.59771 },
  { id: 'sample-2', route: 'X19', name: 'Sample X19', destination: 'Edinburgh', latitude: 55.95836, longitude: -3.47492 },
]

const localTime = new Intl.DateTimeFormat('en-GB', {
  timeStyle: 'medium',
  timeZone: 'Europe/London',
})

function App() {
  const [result, setResult] = useState<BusResponse | null>(null)
  const [showSample, setShowSample] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [stopId, setStopId] = useState('')

  const selectMapStop = useCallback((id: string) => {
    setStopId(id)
    document.getElementById('stop-departures')?.scrollIntoView({ block: 'nearest' })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined

    async function loadBuses() {
      let next: BusResponse

      try {
        const response = await fetch('/api/buses', { signal: controller.signal })
        next = await response.json()
        if (next.status !== 'ok' && next.status !== 'error') {
          throw new Error('Unexpected bus tracker response')
        }
      } catch {
        next = { status: 'error', message: 'Couldn’t reach the bus tracker server.' }
      }

      if (controller.signal.aborted) return

      setResult(next)
      timer = window.setTimeout(loadBuses, refreshInterval)
    }

    void loadBuses()

    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [refresh])

  const snapshot = result?.status === 'ok' ? result.snapshot : null
  const buses = showSample ? sampleBuses : snapshot?.buses ?? []
  const hasPositions = showSample || snapshot !== null

  return (
    <main className="tracker">
      <header className="tracker-header">
        <div>
          <p className="location">West Lothian</p>
          <h1>Winchburgh bus tracker</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setResult(null)
            setShowSample(false)
            setRefresh((value) => value + 1)
          }}
        >
          Refresh live positions
        </button>
      </header>

      <div className="feed-status">
        <p role="status">
          {showSample && 'Sample positions for testing.'}
          {!showSample && !result && 'Checking for live positions…'}
          {!showSample && snapshot && (
            <>
              Feed checked at <time dateTime={snapshot.checkedAt}>{localTime.format(new Date(snapshot.checkedAt))}</time>
              {` · refreshes every ${refreshInterval / 1000} seconds`}
            </>
          )}
          {!showSample && result && result.status !== 'ok' && result.message}
        </p>
        {result && (
          <button className="sample-button" type="button" onClick={() => setShowSample((value) => !value)}>
            {showSample ? 'Back to live view' : 'Show sample positions'}
          </button>
        )}
      </div>

      <Suspense fallback={<p role="status">Loading map…</p>}>
        <BusMap buses={buses} selectedStopId={stopId} onStopSelect={selectMapStop} />
      </Suspense>

      <StopDepartures stopId={stopId} onChange={setStopId} />

      <div className="routes">
        {routes.map(({ number, operator }) => {
          const routeBuses = buses.filter((bus) => bus.route === number)

          return (
            <section className="route" key={number} aria-labelledby={`route-${number}`}>
              <h2 className="route-heading" id={`route-${number}`}>
                <span className="route-number">{number}</span>
                {operator}
              </h2>
              {routeBuses.length > 0 ? (
                <table aria-label={`${number} bus coordinates`}>
                  <thead>
                    <tr>
                      <th scope="col">Vehicle</th>
                      <th scope="col">Latitude</th>
                      <th scope="col">Longitude</th>
                    </tr>
                  </thead>
                  <tbody>
                    {routeBuses.map((bus) => (
                      <tr key={bus.id}>
                        <th scope="row">{bus.name}</th>
                        <td>{bus.latitude.toFixed(5)}</td>
                        <td>{bus.longitude.toFixed(5)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : hasPositions ? (
                <p className="empty-route">
                  {snapshot?.errors?.[number] ?? (snapshot?.source === 'combined'
                    ? `No live positions reported for ${number}.`
                    : 'No buses reported near Winchburgh.')}
                </p>
              ) : null}
            </section>
          )
        })}
      </div>

      <footer>
        {snapshot?.source === 'edinburgh' && !showSample && 'Live positions from City of Edinburgh Council. '}
        {snapshot?.source === 'combined' && !showSample ? (
          <>X38 positions from <a href="https://www.mcgillsscotlandeast.co.uk/services/MBLB/X38">Midland Bluebird</a>. X19 positions, stops and departures from </>
        ) : 'Stops and departures from '}
        <a href="https://bustimes.org/">Bustimes.org</a>.
      </footer>
    </main>
  )
}

export default App
