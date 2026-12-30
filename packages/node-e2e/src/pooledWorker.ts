import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import type { Scenario } from './types.ts'

// Keep one worker per scenario so retained messages accumulate across cycles.
export const pooledWorker = (code: string, run: (worker: Worker) => Promise<void>): Scenario => {
  let worker: Worker
  return {
    async setup() {
      worker = new Worker(
        `
          const { parentPort } = require('node:worker_threads')
          ${code}
          parentPort.ref()
          parentPort.postMessage('ready')
        `,
        { eval: true },
      )
      await once(worker, 'message')
    },
    run: () => run(worker),
    async teardown() {
      await worker.terminate()
    },
  }
}
