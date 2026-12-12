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

function json(body: Result, status = body.status === 'error' ? 502 : 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

// One named instance shares provider requests across all visitors.
export class BusTracker {
  private readonly env: Env
  private readonly cache = new Map<string, { expires: number; result: Promise<Result> }>()

  constructor(_state: unknown, env: Env) {
    this.env = env
  }

  private cached(key: string, load: () => Promise<Result>) {
    const cached = this.cache.get(key)
    if (cached && Date.now() < cached.expires) return cached.result

    // Share the pending request, then start the freshness window on completion.
    const entry = { expires: Infinity, result: load() }
    this.cache.set(key, entry)
    entry.result.then(
      () => { entry.expires = Date.now() + refreshInterval },
      () => { this.cache.delete(key) },
    )
    return entry.result
  }

  async fetch(request: Request): Promise<Response> {
    const env = this.env
    const url = new URL(request.url)
    if (request.method !== 'GET') {
      const response = json({ status: 'error', message: 'Use GET for bus data.' }, 405)
      response.headers.set('Allow', 'GET')
      return response
    }

    if (url.pathname === '/api/buses') {
      return json(await this.cached('buses', () => fetchBuses(
        env.EDINBURGH_TRACKER_API_BASE_URL,
        env.EDINBURGH_TRACKER_API_KEY,
        env.EDINBURGH_TRACKER_USER_KEY,
      )))
    }

    if (url.pathname === '/api/departures') {
      const code = url.searchParams.get('stop')
      const stop = winchburghStops.find(({ id }) => id === code)
      if (!stop) return json({ status: 'error', message: 'This bus stop is not available.' }, 404)
      return json(await this.cached(stop.id, () => fetchDepartures(stop.id)))
    }

    return json({ status: 'error', message: 'Unknown endpoint.' }, 404)
  }
}

type WorkerEnv = Env & {
  BUS_TRACKER: { getByName(name: string): { fetch(request: Request): Promise<Response> } }
}

export default {
  fetch(request: Request, env: WorkerEnv) {
    return env.BUS_TRACKER.getByName('winchburgh').fetch(request)
  },
}
