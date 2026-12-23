import { once } from 'node:events'
import { Worker } from 'node:worker_threads'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const worker = new Worker(
    'require("node:worker_threads").parentPort.once("message", () => {}).postMessage("ready"); setInterval(() => {}, 1e6)',
    {
      eval: true,
      stdout: true,
      stderr: true,
    },
  )
  await once(worker, 'message')
  await worker.terminate()
}
