import { Session } from 'node:inspector/promises'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const session = new Session()
  session.connect()
  await session.post('Profiler.enable')
  await session.post('Profiler.start')
  await session.post('Profiler.stop')
  await session.post('Profiler.disable')
  session.disconnect()
}
