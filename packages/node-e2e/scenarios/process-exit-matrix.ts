import { fork, type ChildProcess } from 'node:child_process'
import cluster from 'node:cluster'
import { writeFileSync } from 'node:fs'
import net from 'node:net'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { listen, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}
const host = '127.0.0.1'

// The child stops responding, so handles that were sent to it are never acknowledged before it is killed.
const childSource = 'process.on("message", () => { while (true); }); process.send("ready")'
const withChild = (name: string, run: (child: ChildProcess) => Promise<void>) => {
  scenarios[name] = {
    setup: () => writeFileSync(`${name}.cjs`, childSource),
    async run() {
      const child = fork(`${name}.cjs`, { execArgv: [] }).on('error', noop)
      await nextEvent(child, 'message')
      await run(child)
      child.kill('SIGKILL')
      await nextEvent(child, 'exit')
    },
  }
}

withChild('fork-killed', async () => {})
withChild('fork-killed-with-messages', async (child) => {
  child.send('hang')
  for (let i = 0; i < 10; i++) child.send('x'.repeat(10_000), noop)
})
withChild('fork-killed-with-socket', async (child) => {
  const server = net.createServer()
  const client = net.connect(await listen(server), host).on('error', noop)
  const socket: net.Socket = await nextEvent(server, 'connection')
  child.send('hang')
  child.send('socket', socket.on('error', noop), noop)
  child.once('exit', () => client.destroy())
  server.close()
})
withChild('fork-killed-with-server', async (child) => {
  const server = net.createServer()
  await listen(server)
  child.send('hang')
  child.send('server', server, noop)
  server.close()
})

let port = 0
scenarios['cluster-worker-killed-with-connections'] = {
  async setup() {
    writeFileSync(
      'cluster-hang.cjs',
      `require("node:net").createServer().listen(+process.env.PORT, "${host}")
       process.on("message", () => { while (true); })`,
    )
    cluster.setupPrimary({ exec: join(process.cwd(), 'cluster-hang.cjs'), execArgv: [] })
    const server = net.createServer()
    port = await listen(server)
    server.close()
    await waitForClose(server)
  },
  async run() {
    const worker = cluster.fork({ PORT: port })
    await nextEvent(worker, 'listening')
    worker.send('hang')
    await delay(20)
    const client = net.connect(port, host).on('error', noop)
    await nextEvent(client, 'connect')
    await delay(20)
    worker.process.kill('SIGKILL')
    await nextEvent(worker, 'exit')
    client.destroy()
  },
}
