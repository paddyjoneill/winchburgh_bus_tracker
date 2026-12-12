import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { refreshInterval, routes } from './buses'
import type { BusResponse } from './buses'
import StopDepartures from './StopDepartures'
import './App.css'

const BusMap = lazy(() => import('./BusMap'))

function App() {
  const [result, setResult] = useState<BusResponse | null>(null)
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
  }, [])

  const snapshot = result?.status === 'ok' ? result.snapshot : null
  const buses = snapshot?.buses ?? []

  return (
    <main className="tracker">
      <h1>Winchburgh bus tracker</h1>

      <Suspense fallback={<p role="status">Loading map…</p>}>
        <BusMap buses={buses} selectedStopId={stopId} onStopSelect={selectMapStop} />
      </Suspense>

      <StopDepartures stopId={stopId} onChange={setStopId} />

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
