import { refreshInterval } from './buses.ts'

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
