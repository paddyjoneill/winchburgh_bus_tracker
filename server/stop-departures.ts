import { checkResponse, type Provider } from './provider.ts'
import { operatorCodes, routes } from '../src/buses.ts'
import type { BusStop, Departure, DeparturesResponse } from '../src/stops.ts'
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

async function bustimesDepartures(stop: string) {
  const response = await fetch(`https://bustimes.org/stops/${stop}/times.json`, {
    headers: { Accept: 'application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  })
  checkResponse(response)
  return readDepartures(await response.json(), Date.now())
}

export async function fetchDepartures(
  { id, routes: stopRoutes }: BusStop, bustimes: Provider, bluebird: Provider,
): Promise<DeparturesResponse> {
  const [board, estimates] = await Promise.allSettled([
    bustimes.departures(id, () => bustimesDepartures(id)),
    stopRoutes.includes('X38') ? bluebird.departures(id, () => bluebirdEstimates(id)) : [],
  ])

  // Copy before merging so an operator prediction never mutates the cached timetable.
  const departures = board.status === 'fulfilled' ? board.value.map(bus => ({ ...bus })) : []
  if (estimates.status === 'fulfilled') {
    for (const estimate of estimates.value) {
      const match = departures.find(bus => bus.route === 'X38' && bus.scheduled === estimate.scheduled)
      if (match) {
        match.due = estimate.due
        match.live = true
      } else {
        // Late buses may already have disappeared from the timetable.
        departures.push(estimate)
      }
    }
  }

  if (board.status === 'rejected' && !departures.length) {
    return { status: 'error', message: 'Couldn’t load departures. Trying again shortly.' }
  }
  const warning = board.status === 'rejected'
    ? 'Bustimes is unavailable. Only live X38 estimates are shown.'
    : estimates.status === 'rejected'
      ? 'Midland Bluebird estimates are unavailable. X38 times may be incomplete.'
      : undefined
  departures.sort((a, b) => a.due.localeCompare(b.due))
  return { status: 'ok', departures: departures.slice(0, 6), warning }
}
