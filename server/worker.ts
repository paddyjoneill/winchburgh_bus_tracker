import { Provider, type CooldownStorage } from './provider.ts'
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
  private readonly bustimes: Provider
  private readonly bluebird: Provider
  private readonly edinburgh: Provider

  constructor(state: { storage: { kv: CooldownStorage } } | null, env: Env) {
    this.env = env
    this.bustimes = new Provider('bustimes', state?.storage.kv)
    this.bluebird = new Provider('bluebird', state?.storage.kv)
    this.edinburgh = new Provider('edinburgh', state?.storage.kv)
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
      return json(await fetchBuses(
        this.bustimes, this.bluebird, this.edinburgh,
        env.EDINBURGH_TRACKER_API_BASE_URL,
        env.EDINBURGH_TRACKER_API_KEY,
        env.EDINBURGH_TRACKER_USER_KEY,
      ))
    }

    if (url.pathname === '/api/departures') {
      const code = url.searchParams.get('stop')
      const stop = winchburghStops.find(({ id }) => id === code)
      if (!stop) return json({ status: 'error', message: 'This bus stop is not available.' }, 404)
      return json(await fetchDepartures(stop, this.bustimes, this.bluebird))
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
