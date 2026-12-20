import { positionLifetime, refreshInterval } from '../src/buses.ts'
import type { BusPosition } from '../src/buses.ts'
import type { Departure } from '../src/stops.ts'

const initialRetryDelay = 15_000

export type CooldownStorage = {
  get(key: string): number | undefined
  put(key: string, value: number): void
}

export class ProviderError extends Error {
  status: number
  retryAt: number

  constructor(response: Response) {
    super(`Provider returned HTTP ${response.status}`)
    this.status = response.status
    const header = response.headers.get('Retry-After')?.trim() ?? ''
    const retryAt = /^\d+$/.test(header) ? Date.now() + Number(header) * 1000 : Date.parse(header)
    this.retryAt = Number.isFinite(retryAt) ? retryAt : 0
  }
}

export function checkResponse(response: Response) {
  if (!response.ok) throw new ProviderError(response)
}

type Entry<T> = {
  pending?: Promise<T>
  value?: T
  freshUntil: number
  retryAt: number
  failures: number
  error?: unknown
}

function empty<T>(): Entry<T> {
  return { freshUntil: 0, retryAt: 0, failures: 0 }
}

// Each feed shares pending and completed requests. Only explicit throttling
// blocks other endpoints on the same provider, including newly selected stops.
export class Provider {
  private positions = empty<BusPosition[]>()
  private stops = new Map<string, Entry<Departure[]>>()
  private blockedUntil: number
  private readonly key: string
  private readonly storage?: CooldownStorage

  constructor(name: string, storage?: CooldownStorage) {
    this.key = 'cooldown:' + name
    this.storage = storage
    this.blockedUntil = storage?.get(this.key) ?? 0
  }

  departures(stop: string, load: () => Promise<Departure[]>) {
    const entry = this.stops.get(stop) ?? empty<Departure[]>()
    this.stops.set(stop, entry)
    return this.read(entry, load)
  }

  async vehicles(load: () => Promise<BusPosition[]>) {
    try {
      return await this.read(this.positions, async () => {
        const buses = await load()
        const fetchedAt = Date.now()
        return buses.map(bus => ({ ...bus, fetchedAt }))
      })
    } catch (error) {
      const fetchedAt = this.positions.value?.[0]?.fetchedAt
      if (!this.positions.value || fetchedAt === undefined || Date.now() - fetchedAt >= positionLifetime) throw error
      return this.positions.value.map(bus => ({ ...bus, lastKnown: true }))
    }
  }

  private async read<T>(entry: Entry<T>, load: () => Promise<T>): Promise<T> {
    const now = Date.now()
    if (entry.pending) return entry.pending
    if (entry.value !== undefined && now < entry.freshUntil) return entry.value
    if (now < entry.retryAt) throw entry.error
    if (now < this.blockedUntil) throw new Error('Provider cooling down')

    entry.pending = load().then(value => {
      entry.value = value
      entry.freshUntil = Date.now() + refreshInterval
      entry.failures = 0
      entry.error = undefined
      return value
    }).catch(error => {
      const delay = Math.min(initialRetryDelay * 2 ** entry.failures, 300_000)
      entry.failures += 1
      console.warn(this.key, 'feed request failed', error instanceof ProviderError ? error.status : 'network or parsing error')
      entry.retryAt = Date.now() + delay
      entry.error = error
      if (error instanceof ProviderError && (error.status === 429 || error.retryAt > Date.now())) {
        this.blockedUntil = Math.max(this.blockedUntil, entry.retryAt, error.retryAt)
        this.storage?.put(this.key, this.blockedUntil)
      }
      throw error
    }).finally(() => { entry.pending = undefined })
    return entry.pending
  }
}
