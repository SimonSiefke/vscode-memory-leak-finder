import timers from 'node:timers/promises'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const run = async () => {
  await timers.setTimeout(1, undefined, { signal })
  await timers.setImmediate(undefined, { signal })
  for await (const _ of timers.setInterval(1, undefined, { signal })) break
  const controller = new AbortController()
  const canceled = timers.setTimeout(300_000, undefined, { signal: controller.signal }).catch(() => {})
  controller.abort()
  await canceled
  clearTimeout(+setTimeout(() => {}, 300_000))
}
