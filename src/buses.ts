export const refreshInterval = 10_000

export const positionLifetime = 120_000

export const routes = [
  { number: 'X38', operator: 'McGill’s Midland Bluebird' },
  { number: 'X19', operator: 'Lothian Country' },
] as const

export const operatorCodes = {
  X38: ['MID', 'MBLB', 'MESC'],
  X19: ['NELB', 'LOTH', 'LCB'],
}

export type BusPosition = {
  route: (typeof routes)[number]['number']
  id: string
  name: string
  destination?: string
  heading?: number
  reportedAt?: number
  fetchedAt?: number
  lastKnown?: boolean
  latitude: number
  longitude: number
}

export type BusSnapshot = {
  source: 'combined' | 'edinburgh'
  errors?: Partial<Record<BusPosition['route'], string>>
  checkedAt: string
  buses: BusPosition[]
}

export type BusResponse =
  | { status: 'ok'; snapshot: BusSnapshot }
  | { status: 'error'; message: string }
