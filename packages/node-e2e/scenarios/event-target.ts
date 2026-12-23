export const runtimes = ['node', 'bun']

const target = new EventTarget()
const { signal } = new AbortController()

export const run = () => {
  const controller = new AbortController()
  target.addEventListener('a', () => {}, { signal: controller.signal })
  controller.abort()
  const once = () => {}
  target.addEventListener('b', once, { once: true, signal })
  target.dispatchEvent(new Event('b'))
}
