// Let a Telegram deadline release work that is waiting on startup or an API which has not returned yet.
export function raceAbort<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal)
    return work
  signal.throwIfAborted()

  let onAbort: (() => void) | undefined
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
    if (signal.aborted)
      onAbort()
  })
  return Promise.race([work, aborted]).finally(() => {
    if (onAbort)
      signal.removeEventListener('abort', onAbort)
  })
}
