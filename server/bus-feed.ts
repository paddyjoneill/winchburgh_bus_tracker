import { ProviderError, checkResponse, type Provider } from './provider.ts'
import { operatorCodes, routes } from '../src/buses.ts'
import type { BusPosition, BusResponse } from '../src/buses.ts'

// Winchburgh and the immediate approaches from Bridgend, Kirkliston and Uphall.
const bounds = { north: 55.984, south: 55.937, east: -3.425, west: -3.505 }

const x19Url = 'https://bustimes.org/vehicles.json?service=78620'
const x38Url = 'https://www.mcgillsscotlandeast.co.uk/_ajax/lines/vehicles?lines%5B0%5D=MESC:X38&lines%5B1%5D=MBLB:X38'

function readHeading(value: unknown) {
  if (typeof value === 'number' && value >= 0 && value <= 360) return value % 360
}

function readPoint(coordinates: unknown) {
  if (!Array.isArray(coordinates)) return
  const [longitude, latitude] = coordinates
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90) return
  if (typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return
  return { latitude, longitude }
}

function sortPositions(buses: Iterable<BusPosition>): BusPosition[] {
  return [...buses].sort((a, b) => a.name.localeCompare(b.name, 'en-GB', { numeric: true }))
}

function readPositions(payload: unknown): BusPosition[] {
  if (!payload || typeof payload !== 'object' || !('items' in payload) || !Array.isArray(payload.items)) {
    throw new Error('Unexpected AreaSearch response')
  }

  const buses = new Map<string, BusPosition>()

  for (const item of payload.items as unknown[]) {
    if (!item || typeof item !== 'object' || !('type' in item) || item.type !== 'VEHICLE') continue

    const { id, name, latitude, longitude, publicservicename, operator } = item as Record<string, unknown>
    const route = routes.find(({ number }) => number === String(publicservicename).trim().toUpperCase())
    if (!route || !operatorCodes[route.number].includes(String(operator).trim().toUpperCase())) continue
    if (typeof id !== 'string' && typeof id !== 'number') continue
    if (typeof latitude !== 'number' || !Number.isFinite(latitude)) continue
    if (typeof longitude !== 'number' || !Number.isFinite(longitude)) continue
    if (latitude < bounds.south || latitude > bounds.north) continue
    if (longitude < bounds.west || longitude > bounds.east) continue

    buses.set(`${route.number}:${id}`, {
      id: String(id),
      route: route.number,
      name: typeof name === 'string' && name.trim() ? name : String(id),
      latitude,
      longitude,
    })
  }

  return sortPositions(buses.values())
}

function readBustimesPositions(payload: unknown): BusPosition[] {
  if (!Array.isArray(payload)) throw new Error('Unexpected Bustimes response')

  const buses = new Map<number, BusPosition>()

  for (const item of payload as unknown[]) {
    if (!item || typeof item !== 'object') continue

    const { id, service_id, coordinates, vehicle, destination, heading, datetime } = item as Record<string, unknown>
    if (service_id !== 78620 || typeof id !== 'number' || !Number.isInteger(id)) continue
    const point = readPoint(coordinates)
    if (!point) continue

    const reportedAt = typeof datetime === 'string' ? Date.parse(datetime) : NaN
    const name = vehicle && typeof vehicle === 'object' && 'name' in vehicle ? vehicle.name : undefined
    buses.set(id, {
      id: String(id),
      route: 'X19',
      reportedAt: Number.isFinite(reportedAt) ? reportedAt : undefined,
      heading: readHeading(heading),
      name: typeof name === 'string' && name.trim() ? name.trim() : String(id),
      destination: typeof destination === 'string' ? destination.trim() || undefined : undefined,
      ...point,
    })
  }

  return sortPositions(buses.values())
}

function readBluebirdPositions(payload: unknown): BusPosition[] {
  if (!payload || typeof payload !== 'object' || !('features' in payload) || !Array.isArray(payload.features)) {
    throw new Error('Unexpected Midland Bluebird response')
  }

  const buses = new Map<string, BusPosition>()
  for (const feature of payload.features) {
    const properties = feature?.properties
    if (properties?.line !== 'X38' || feature.geometry?.type !== 'Point') continue
    const point = readPoint(feature.geometry.coordinates)
    const { vehicle, direction, meta } = properties
    if (!point || (typeof vehicle !== 'string' && typeof vehicle !== 'number')) continue
    const id = String(vehicle).trim()
    if (!id) continue

    // The X38 timetable defines outbound as Edinburgh and inbound as Falkirk.
    const destination = direction === 'outbound' ? 'Edinburgh' : direction === 'inbound' ? 'Falkirk' : undefined
    const plate = meta?.number_plate
    buses.set(id, {
      id,
      route: 'X38',
      heading: readHeading(properties.bearing),
      name: typeof plate === 'string' && plate.trim() ? `${id} - ${plate.trim()}` : id,
      destination,
      ...point,
    })
  }
  return sortPositions(buses.values())
}

async function fetchPositions(url: string, parse: (payload: unknown) => BusPosition[]) {
  const response = await fetch(url, {
    headers: { Accept: 'application/geo+json, application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  })
  checkResponse(response)
  return parse(await response.json())
}

async function fetchRouteFeeds(bustimes: Provider, bluebird: Provider): Promise<BusResponse> {
  const [x19, x38] = await Promise.allSettled([
    bustimes.vehicles(() => fetchPositions(x19Url, readBustimesPositions)),
    bluebird.vehicles(() => fetchPositions(x38Url, readBluebirdPositions)),
  ])
  if (x19.status === 'rejected' && x38.status === 'rejected') {
    return { status: 'error', message: 'Couldn’t load live positions from Bustimes or Midland Bluebird.' }
  }

  return {
    status: 'ok',
    snapshot: {
      source: 'combined',
      checkedAt: new Date().toISOString(),
      buses: [
        ...(x19.status === 'fulfilled' ? x19.value : []),
        ...(x38.status === 'fulfilled' ? x38.value : []),
      ],
      errors: {
        X19: x19.status === 'rejected' ? 'Couldn’t load X19 positions from Bustimes.' : undefined,
        X38: x38.status === 'rejected' ? 'Couldn’t load X38 positions from Midland Bluebird.' : undefined,
      },
    },
  }
}

export async function fetchBuses(
  bustimes: Provider,
  bluebird: Provider,
  edinburgh: Provider,
  baseUrl?: string,
  apiKey?: string,
  userKey?: string,
): Promise<BusResponse> {
  if (!baseUrl || (!apiKey && !userKey)) {
    return fetchRouteFeeds(bustimes, bluebird)
  }

  try {
    const buses = await edinburgh.vehicles(async () => {
      const url = new URL(baseUrl)
      if (url.protocol !== 'https:') throw new Error('HTTPS is required')
      const prefix = url.pathname.replace(/\/$/, '')
      const tokenPath = apiKey ? `/${encodeURIComponent(apiKey)}` : ''
      url.pathname = `${prefix}${tokenPath}/AreaSearch`
      url.search = new URLSearchParams({
        ne_lat: String(bounds.north),
        ne_long: String(bounds.east),
        sw_lat: String(bounds.south),
        sw_long: String(bounds.west),
      }).toString()

      const headers = new Headers({ Accept: 'application/json' })
      if (userKey) headers.set('User_Key', userKey)

      const response = await fetch(url, {
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      })

      checkResponse(response)
      return readPositions(await response.json())
    })
    return { status: 'ok', snapshot: { source: 'edinburgh', buses, checkedAt: new Date().toISOString() } }
  } catch (error) {
    if (error instanceof ProviderError && (error.status === 401 || error.status === 403)) {
      return { status: 'error', message: 'Edinburgh Travel Tracker rejected the API credentials.' }
    }
    return { status: 'error', message: 'Couldn’t read the live positions from Edinburgh Travel Tracker.' }
  }
}
