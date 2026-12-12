import { refreshInterval } from './buses.ts'

// Allow the Worker’s 10-second provider timeout to return a partial result.
// Timing out this request must not cancel the next poll.
export async function fetchTrackerJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  })
  return response.json()
}

export function pollWhileVisible(load: (signal: AbortSignal) => Promise<void>) {
  let controller: AbortController | undefined
  let timer: number | undefined

  function stop() {
    window.clearTimeout(timer)
    controller?.abort()
    controller = undefined
  }

  async function poll() {
    if (document.visibilityState !== 'visible') return
    controller = new AbortController()
    const { signal } = controller
    await load(signal)
    if (!signal.aborted) timer = window.setTimeout(poll, refreshInterval)
  }

  function visibilityChanged() {
    stop()
    if (document.visibilityState === 'visible') void poll()
  }

  document.addEventListener('visibilitychange', visibilityChanged)
  visibilityChanged()
  return () => {
    document.removeEventListener('visibilitychange', visibilityChanged)
    stop()
  }
}
