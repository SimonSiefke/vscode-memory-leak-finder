const { signal } = new AbortController()
let runs = 0

// Adds a single listener after the warmup of two runs, like something that is initialized lazily.
export const run = () => {
  if (++runs === 4) signal.addEventListener('abort', () => {})
}
