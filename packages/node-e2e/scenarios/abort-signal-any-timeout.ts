export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

// The source signal is long-lived, so unreferenced dependent signals must be collectable.
export const run = async () => {
  AbortSignal.any([signal, AbortSignal.timeout(300_000)])
  const combined = AbortSignal.any([signal])
  const listener = () => {}
  combined.addEventListener('abort', listener)
  combined.removeEventListener('abort', listener)
}
