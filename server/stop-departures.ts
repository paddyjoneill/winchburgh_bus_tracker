import { operatorCodes, routes } from '../src/buses.ts'
import type { Departure, DeparturesResponse } from '../src/stops.ts'
import { bluebirdEstimates } from './bluebird-departures.ts'

function readDepartures(payload: unknown, now: number): Departure[] {
  if (!payload || typeof payload !== 'object' || !('times' in payload) || !Array.isArray(payload.times)) {
    throw new Error('Unexpected Bustimes departure response')
  }

  const departures = new Map<number, Departure>()
  for (const row of payload.times as unknown[]) {
    if (!row || typeof row !== 'object') continue

    const item = row as Record<string, unknown>
    const { id, service, destination } = item
    if (typeof id !== 'number' || !Number.isInteger(id)) continue
    if (!service || typeof service !== 'object' || !('line_name' in service)) continue

    const route = routes.find(({ number }) => number === service.line_name)
    if (!route || !('operators' in service) || !Array.isArray(service.operators)) continue
    if (!service.operators.some(operator => operatorCodes[route.number].includes(operator?.id))) continue

    const estimate = readTime(item.expected_departure_time) ?? readTime(item.expected_arrival_time)
    const scheduled = readTime(item.aimed_departure_time) ?? readTime(item.aimed_arrival_time)
    const due = estimate ?? scheduled
    if (due === undefined || due < now) continue

    const name = destination && typeof destination === 'object' && 'name' in destination ? destination.name : undefined
    if (departures.get(id)?.live && estimate === undefined) continue
    departures.set(id, {
      id,
      route: route.number,
      destination: typeof name === 'string' && name.trim() ? name.trim() : 'Destination unavailable',
      due: new Date(due).toISOString(),
      scheduled: scheduled === undefined ? undefined : new Date(scheduled).toISOString(),
      live: estimate !== undefined,
    })
  }

  return [...departures.values()]
}

function readTime(value: unknown): number | undefined {
  if (typeof value !== 'string') return
  const time = Date.parse(value)
  if (Number.isFinite(time)) return time
}

export async function fetchDepartures(stop: string): Promise<DeparturesResponse> {
  try {
    const [response, estimates] = await Promise.all([
      fetch(`https://bustimes.org/stops/${stop}/times.json`, {
        headers: { Accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      }),
      bluebirdEstimates(stop).catch(() => []),
    ])
    if (!response.ok) throw new Error('Bustimes request failed')
    const departures = readDepartures(await response.json(), Date.now())
    for (const estimate of estimates) {
      const match = departures.find(bus => bus.route === 'X38' && bus.scheduled === estimate.scheduled)
      if (match) {
        match.due = estimate.due
        match.live = true
      } else {
        // Bustimes can already have removed a late bus from its timetable.
        departures.push(estimate)
      }
    }
    departures.sort((a, b) => a.due.localeCompare(b.due))
    return { status: 'ok', departures: departures.slice(0, 6) }
  } catch {
    return { status: 'error', message: 'Couldn’t get departure times from Bustimes. Trying again shortly.' }
  }
}
