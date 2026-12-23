import cluster from 'node:cluster'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const runtimes = ['node', 'bun']

export const setup = async () => {
  await writeFile('worker.cjs', 'require("node:http").createServer((q, s) => s.end("ok")).listen(0, "127.0.0.1")')
  cluster.setupPrimary({ exec: join(process.cwd(), 'worker.cjs'), execArgv: [] })
}

export const run = async () => {
  const worker = cluster.fork()
  await once(worker, 'listening')
  worker.disconnect()
  await once(worker, 'exit')
}
