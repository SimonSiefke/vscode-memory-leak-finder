import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'

const workerPath = fileURLToPath(new URL('../../../bin/heap-snapshot-parsing-worker.js', import.meta.url))

export interface HelperWorker extends AsyncDisposable {
  readonly invoke: (method: string, ...params: readonly unknown[]) => Promise<any>
}

export const createHelperWorker = (): HelperWorker => {
  const worker = new Worker(workerPath)
  const pending = new Map<number, PromiseWithResolvers<any>>()
  let failure: Error | undefined
  let nextId = 1

  const fail = (error: Error): void => {
    failure ||= error
    for (const { reject } of pending.values()) {
      reject(failure)
    }
    pending.clear()
  }

  worker.on('message', ({ error, id, result }) => {
    const request = pending.get(id)
    pending.delete(id)
    if (error) {
      request?.reject(new Error(error))
    } else {
      request?.resolve(result)
    }
  })
  worker.on('error', fail)
  worker.on('exit', (code) => fail(new Error(`Heap snapshot helper worker exited with code ${code}`)))

  return {
    async [Symbol.asyncDispose]() {
      await worker.terminate()
    },
    async invoke(method, ...params) {
      if (failure) {
        throw failure
      }
      const id = nextId++
      const request = Promise.withResolvers<any>()
      pending.set(id, request)
      worker.postMessage({ id, method, params })
      return request.promise
    },
  }
}
