import domain from 'node:domain'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const current = domain.create()
  current.on('error', () => {})
  await current.run(() => new Promise<void>((resolve) => setImmediate(resolve)))
  current.exit()
}
