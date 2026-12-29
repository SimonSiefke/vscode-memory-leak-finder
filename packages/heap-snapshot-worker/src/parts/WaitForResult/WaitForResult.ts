import type { Worker } from 'node:worker_threads'
import type { Snapshot } from '../Snapshot/Snapshot.ts'
import { decodeStringChunks } from '../DecodeStringChunks/DecodeStringChunks.ts'

interface WorkerMessage {
  readonly error?: string
  readonly result?: unknown
  readonly stringChunks?: readonly Uint8Array[]
}

/**
 * Waits for a result from the worker, either a message or exit event.
 * The worker can send the encoded strings in a separate message before the result, they are then added to the result.
 * @param {Worker} worker - The worker to wait for
 * @returns {Promise<unknown>} - The result from the worker
 */
export const waitForResult = (worker: Worker): Promise<Snapshot> => {
  const { promise, reject, resolve } = Promise.withResolvers<Snapshot>()

  let strings: readonly string[] | undefined

  const cleanup = (): void => {
    // Clean up listeners
    worker.off('message', messageHandler)
    worker.off('exit', exitHandler)
  }

  const messageHandler = (message: WorkerMessage): void => {
    if (message.stringChunks) {
      try {
        strings = decodeStringChunks(message.stringChunks)
      } catch (error) {
        cleanup()
        reject(error)
      }
      return
    }
    cleanup()
    if (message.error) {
      reject(new Error(message.error))
    } else {
      const snapshot = message.result as Snapshot
      resolve(strings ? { ...snapshot, strings } : snapshot)
    }
  }

  const exitHandler = (code: number) => {
    cleanup()
    if (code === 0) {
      reject(new Error('Worker exited unexpectedly'))
    } else {
      reject(new Error(`Worker stopped with exit code ${code}`))
    }
  }

  // Set up event listeners
  worker.on('message', messageHandler)
  worker.on('exit', exitHandler)

  return promise
}
