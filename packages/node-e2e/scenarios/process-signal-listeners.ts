export const runtimes = ['node', 'bun']

export const run = () => {
  const listener = () => {}
  process.on('SIGUSR2', listener)
  process.off('SIGUSR2', listener)
  process.once('beforeExit', listener)
  process.off('beforeExit', listener)
}
