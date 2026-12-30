// One signal survives every cycle. Only its listener count grows.
const { signal } = new AbortController()

export const run = () => {
  signal.addEventListener('abort', () => {}, { once: true })
}
