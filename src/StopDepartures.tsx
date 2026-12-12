import { useEffect, useState } from 'react'
import { refreshInterval } from './buses'
import { winchburghStops } from './stops'
import type { DeparturesResponse } from './stops'

const departureTime = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/London',
})

function Departures({ stopId, stopName }: { stopId: string; stopName: string }) {
  const [result, setResult] = useState<DeparturesResponse | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined

    async function loadDepartures() {
      let next: DeparturesResponse
      try {
        const query = new URLSearchParams({ stop: stopId })
        const response = await fetch(`/api/departures?${query}`, { signal: controller.signal })
        next = await response.json()
        if (next.status !== 'error' && (next.status !== 'ok' || !Array.isArray(next.departures))) {
          throw new Error('Unexpected departure response')
        }
      } catch {
        next = { status: 'error', message: 'Couldn’t load departures. Trying again shortly.' }
      }

      if (controller.signal.aborted) return
      setResult(next)
      timer = window.setTimeout(loadDepartures, refreshInterval)
    }

    void loadDepartures()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [stopId])

  if (!result) return <p className="empty-route" role="status">Loading departures…</p>
  if (result.status === 'error') return <p className="empty-route" role="status">{result.message}</p>
  if (!result.departures.length) {
    return <p className="empty-route" role="status">No upcoming X19 or X38 departures found.</p>
  }

  return (
    <table aria-label={`Departures from ${stopName}`}>
      <thead>
        <tr>
          <th scope="col">Bus</th>
          <th scope="col">Destination</th>
          <th scope="col">Due</th>
        </tr>
      </thead>
      <tbody>
        {result.departures.map(({ id, route, destination, due, live, scheduled }) => (
          <tr key={id}>
            <th scope="row">{route}</th>
            <td>{destination}</td>
            <td>
              <time dateTime={due} className={live ? 'live-time' : undefined}>
                {live && 'Live '}{departureTime.format(new Date(due))}
              </time>
              {live && scheduled ? (
                <span className="departure-type">
                  Scheduled <time dateTime={scheduled}>{departureTime.format(new Date(scheduled))}</time>
                </span>
              ) : !live && <span className="departure-type">Scheduled</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function StopDepartures({ stopId, onChange }: { stopId: string; onChange: (id: string) => void }) {
  const selectedStop = winchburghStops.find(({ id }) => id === stopId)

  return (
    <section className="route stop-departures" id="stop-departures" aria-labelledby="stop-departures-heading">
      <div className="stop-picker">
        <h2 id="stop-departures-heading">Next departures</h2>
        <label htmlFor="bus-stop">Bus stop</label>
        <select id="bus-stop" value={stopId} onChange={(event) => onChange(event.target.value)}>
          <option value="">Choose a stop</option>
          {winchburghStops.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      {selectedStop ? (
        <Departures key={selectedStop.id} stopId={selectedStop.id} stopName={selectedStop.name} />
      ) : (
        <p className="empty-route">Select a stop on the map or from the list to see its X19 and X38 times.</p>
      )}
    </section>
  )
}
