import type { Departure } from '../src/stops.ts'

const x38Stops = new Set([
  '6290WB01', '6290WB02', '6290WB03', '6290WB04', '6290WB11', '6290WB12',
  '6290WB13', '6290WB14', '6290WB15', '6290WB17', '6290WB28', '6290WB32',
])

const londonClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit',
})

// The operator gives local clock times. Resolve them around the board timestamp,
// including departures either side of midnight and the UK summer time change.
function clockTime(clock: string, reference: number) {
  const [hours, minutes] = clock.split(':').map(Number)
  const date = new Date(reference)
  const utc = date.setUTCHours(hours, minutes, 0, 0)
  for (const day of [0, -1, 1]) {
    for (const offset of [0, 1]) {
      const candidate = utc + (day * 24 - offset) * 3_600_000
      if (Math.abs(candidate - reference) < 12 * 3_600_000 && londonClock.format(candidate) === clock) {
        return candidate
      }
    }
  }
}

export async function bluebirdEstimates(stop: string): Promise<Departure[]> {
  if (!x38Stops.has(stop)) return []
  const response = await fetch(`https://www.mcgillsscotlandeast.co.uk/stops/${stop}`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error('Midland Bluebird board unavailable')
  const html = await response.text()
  const timestamp = Date.parse(response.headers.get('date') ?? '') || Date.now()
  const estimates: Departure[] = []

  // Only the operator's "expected" rows contain live predictions.
  for (const [, attributes, body] of html.matchAll(/<a class="single-visit single-visit--expected"([^>]*)>([\s\S]*?)<\/a>/g)) {
    const journey = attributes.match(/\/journey\/(?:MBLB|MESC):[^"]+?:X38:[^"]*?time=(\d\d:\d\d)/)
    const destination = body.match(/class="single-visit__description">([^<]+)</)?.[1].trim()
    const display = body.match(/class="single-visit__arrival-time__cell">([^<]+)</)?.[1].trim()
    if (!journey || !destination || !display) continue
    const scheduled = clockTime(journey[1], timestamp)
    if (scheduled === undefined) continue

    const countdown = display.match(/^(\d+) mins?$/i)
    let due: number | undefined
    if (/^due( now)?$/i.test(display)) due = timestamp
    else if (countdown) due = timestamp + Number(countdown[1]) * 60_000
    else if (/^\d\d:\d\d$/.test(display)) due = clockTime(display, scheduled)
    if (due === undefined || due + 60_000 <= Date.now()) continue

    estimates.push({
      id: `X38-${scheduled}`,
      route: 'X38',
      destination: destination.replaceAll('&amp;', '&').replaceAll('&#039;', "'"),
      scheduled: new Date(scheduled).toISOString(),
      due: new Date(due).toISOString(),
      live: true,
    })
  }
  return estimates
}
