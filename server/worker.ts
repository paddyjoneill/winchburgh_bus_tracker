import { refreshInterval } from '../src/buses.ts'
import type { BusResponse } from '../src/buses.ts'
import { winchburghStops } from '../src/stops.ts'
import type { DeparturesResponse } from '../src/stops.ts'
import { fetchBuses } from './bus-feed.ts'
import { fetchDepartures } from './stop-departures.ts'

type Env = {
  EDINBURGH_TRACKER_API_BASE_URL?: string
  EDINBURGH_TRACKER_API_KEY?: string
  EDINBURGH_TRACKER_USER_KEY?: string
}

type Result = BusResponse | DeparturesResponse

// Only completed data can be reused safely across Worker request contexts.
const cache = new Map<string, { startedAt: number; result: Result }>()

async function cached(key: string, load: () => Promise<Result>) {
  const entry = cache.get(key)
  const startedAt = Date.now()
  if (entry && startedAt - entry.startedAt < refreshInterval) return entry.result

  const result = await load()
  if ((cache.get(key)?.startedAt ?? 0) < startedAt) cache.set(key, { startedAt, result })
  return result
}

function json(body: Result, status = body.status === 'error' ? 502 : 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method !== 'GET') {
      const response = json({ status: 'error', message: 'Use GET for bus data.' }, 405)
      response.headers.set('Allow', 'GET')
      return response
    }

    if (url.pathname === '/api/buses') {
      return json(await cached('buses', () => fetchBuses(
        env.EDINBURGH_TRACKER_API_BASE_URL,
        env.EDINBURGH_TRACKER_API_KEY,
        env.EDINBURGH_TRACKER_USER_KEY,
      )))
    }

    if (url.pathname === '/api/departures') {
      const code = url.searchParams.get('stop')
      const stop = winchburghStops.find(({ id }) => id === code)
      if (!stop) return json({ status: 'error', message: 'This bus stop is not available.' }, 404)
      return json(await cached(stop.id, () => fetchDepartures(stop.id)))
    }

    return json({ status: 'error', message: 'Unknown endpoint.' }, 404)
  },
}
