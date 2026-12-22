import type { EventEmitter } from 'node:events'
import type { AddressInfo, Server } from 'node:net'

export { waitForClose } from './waitForClose.ts'

// Never aborted. Finished operations must remove their listeners from it.
export const longLivedSignal = new AbortController().signal

export const noop = () => {}

export const nextEvent = (emitter: Pick<EventEmitter, 'once'>, event: string): Promise<any> =>
  new Promise((resolve) => emitter.once(event, resolve))

export const listen = async (server: Server): Promise<number> => {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })
  return (server.address() as AddressInfo).port
}

export const callback = <T = unknown>(start: (done: (error: any, value?: any) => void) => void): Promise<T> =>
  new Promise((resolve, reject) => start((error, value) => (error ? reject(error) : resolve(value))))

// For operations that are supposed to fail.
export const expectError = async (start: () => unknown): Promise<void> => {
  try {
    await start()
  } catch {
    return
  }
  throw new Error('Expected the operation to fail')
}

export const ignoreError = async (start: () => unknown): Promise<void> => {
  try {
    await start()
  } catch {}
}
