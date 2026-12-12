import type { BusPosition } from './buses.ts'

export type Departure = {
  id: number | string
  route: BusPosition['route']
  destination: string
  due: string
  scheduled?: string
  live: boolean
}

export type DeparturesResponse =
  | { status: 'ok'; departures: Departure[]; warning?: string }
  | { status: 'error'; message: string }

export type BusStop = {
  id: string
  name: string
  routes: readonly BusPosition['route'][]
  coordinates: [longitude: number, latitude: number]
}

// Winchburgh stops served by the X19 or X38, from Bustimes.org and NaPTAN.
export const winchburghStops: readonly BusStop[] = [
  { id: '6290WB27', name: 'Broomhouse Drive (eastbound)', routes: ['X19'], coordinates: [-3.4499371, 55.9624478] },
  { id: '6290WB33', name: 'Broomhouse Drive (northwestbound)', routes: ['X19'], coordinates: [-3.4510395, 55.9632255] },
  { id: '6290WB23', name: 'Clay Pit Pond (eastbound)', routes: ['X19'], coordinates: [-3.4622605, 55.9634074] },
  { id: '6290WB24', name: 'Clay Pit Pond (westbound)', routes: ['X19'], coordinates: [-3.4625129, 55.9633055] },
  { id: '6290WB08', name: 'Craigton Place (northbound)', routes: ['X19'], coordinates: [-3.461456, 55.956805] },
  { id: '6290WB07', name: 'Craigton Place (southbound)', routes: ['X19'], coordinates: [-3.461177, 55.957175] },
  { id: '6290WB09', name: 'Glass Road (northbound)', routes: ['X19'], coordinates: [-3.462332, 55.954566] },
  { id: '6290WB10', name: 'Glass Road (southbound)', routes: ['X19'], coordinates: [-3.462426, 55.954071] },
  { id: '6290WB15', name: 'Glendevon (westbound)', routes: ['X38'], coordinates: [-3.479164, 55.961248] },
  { id: '6290WB17', name: 'Glendevon Garage (eastbound)', routes: ['X38'], coordinates: [-3.478509, 55.961274] },
  { id: '6290WB06', name: 'Health Centre (northbound)', routes: ['X19'], coordinates: [-3.461474, 55.958699] },
  { id: '6290WB05', name: 'Health Centre (southbound)', routes: ['X19'], coordinates: [-3.46121, 55.958927] },
  { id: '6290WB19', name: 'Lamond Crescent (eastbound)', routes: ['X19'], coordinates: [-3.4725571, 55.9628713] },
  { id: '6290WB20', name: 'Lamond Crescent (westbound)', routes: ['X19'], coordinates: [-3.4732524, 55.9626204] },
  { id: '6290WB11', name: 'Millgate (eastbound)', routes: ['X19', 'X38'], coordinates: [-3.465023, 55.960078] },
  { id: '6290WB12', name: 'Millgate (westbound)', routes: ['X19', 'X38'], coordinates: [-3.467246, 55.960095] },
  { id: '6290WB30', name: 'Niddry Cottages (eastbound)', routes: ['X19'], coordinates: [-3.463616, 55.952222] },
  { id: '6290WB31', name: 'Niddry Cottages (westbound)', routes: ['X19'], coordinates: [-3.463614, 55.952168] },
  { id: '6290WB32', name: 'Niddry Mains (eastbound)', routes: ['X19', 'X38'], coordinates: [-3.4460806, 55.9617024] },
  { id: '6290WB28', name: 'Niddry Mains (westbound)', routes: ['X19', 'X38'], coordinates: [-3.4477599, 55.9616287] },
  { id: '6290WB21', name: "Sainsbury's (eastbound)", routes: ['X19'], coordinates: [-3.4671448, 55.9633583] },
  { id: '6290WB22', name: "Sainsbury's (westbound)", routes: ['X19'], coordinates: [-3.4671393, 55.9632146] },
  { id: '6290WB01', name: 'School (eastbound)', routes: ['X38'], coordinates: [-3.456032, 55.959653] },
  { id: '6290WB02', name: 'School (westbound)', routes: ['X38'], coordinates: [-3.456909, 55.959544] },
  { id: '6290WB03', name: 'Station Road (eastbound)', routes: ['X38'], coordinates: [-3.458455, 55.959759] },
  { id: '6290WB04', name: 'Station Road (westbound)', routes: ['X38'], coordinates: [-3.46082, 55.959623] },
  { id: '6290WB26', name: 'Station View (westbound)', routes: ['X19'], coordinates: [-3.45871, 55.9635663] },
  { id: '6290WB13', name: 'Tippetknowes Estate (eastbound)', routes: ['X19', 'X38'], coordinates: [-3.469742, 55.960443] },
  { id: '6290WB14', name: 'Tippetknowes Estate (westbound)', routes: ['X19', 'X38'], coordinates: [-3.471972, 55.960542] },
  { id: '6290WB35', name: 'Violet Wynd (northwestbound)', routes: ['X19'], coordinates: [-3.454124, 55.964312] },
  { id: '6290WB34', name: 'Violet Wynd (southeastbound)', routes: ['X19'], coordinates: [-3.4541922, 55.9644194] },
  { id: '6290WB18', name: 'Winchburgh School Campus (northbound)', routes: ['X19'], coordinates: [-3.4789661, 55.9620577] },
]
