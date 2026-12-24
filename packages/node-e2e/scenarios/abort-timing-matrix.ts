import cp from 'node:child_process'
import dgram from 'node:dgram'
import dns from 'node:dns'
import fs, { promises } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import net from 'node:net'
import { PassThrough } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'
import tls from 'node:tls'
import zlib from 'node:zlib'
import { cert, key } from '../src/certificate.ts'
import { listen, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}
const host = '127.0.0.1'

// Every operation is stopped at different moments: right away, in the next tick, after one event loop turn and later.
const moments: readonly (() => unknown)[] = [noop, () => null, () => new Promise(setImmediate), () => delay(1), () => delay(3)]

const prepare = () => fs.writeFileSync('abort-input', Buffer.alloc(200_000, 'a\n'))

const withSignal = (name: string, start: (signal: AbortSignal) => Promise<unknown>) => {
  scenarios[name] = {
    setup: prepare,
    async run() {
      for (const wait of moments) {
        const controller = new AbortController()
        const settled = start(controller.signal).catch(noop)
        await wait()
        controller.abort()
        await settled
      }
    },
  }
}

const withDestroy = (name: string, create: () => any, server?: () => net.Server) => {
  let running: net.Server | undefined
  let port = 0
  scenarios[name] = {
    async setup() {
      prepare()
      running = server?.()
      if (running) port = await listen(running)
    },
    async run() {
      for (const wait of moments) {
        const value = (create as (port: number) => any)(port).on('error', noop)
        const closed = waitForClose(value)
        await wait()
        if (value.destroyed && value.closed) continue
        value.destroy()
        await closed
      }
    },
    teardown() {
      running?.close()
    },
  }
}

const readAll = async (iterable: AsyncIterable<unknown>) => {
  for await (const _ of iterable);
}

withSignal('fs-promises-read-file', (signal) => promises.readFile('abort-input', { signal }))
withSignal('fs-promises-write-file', (signal) => promises.writeFile('abort-output', Buffer.alloc(200_000), { signal }))
withSignal('fs-promises-watch', (signal) => readAll(promises.watch('.', { signal })))
withSignal('fs-promises-watch-recursive', (signal) => readAll(promises.watch('.', { signal, recursive: true })))
withSignal('fs-read-file', (signal) => new Promise((resolve) => fs.readFile('abort-input', { signal }, resolve)))
withSignal('fs-write-file', (signal) => new Promise((resolve) => fs.writeFile('abort-output', Buffer.alloc(200_000), { signal }, resolve)))
withSignal('fs-read-stream-signal', (signal) => waitForClose(fs.createReadStream('abort-input', { signal }).on('error', noop).resume()))
withSignal('stream-pipeline-gzip', (signal) =>
  pipeline(fs.createReadStream('abort-input'), zlib.createGzip(), fs.createWriteStream('abort-gzip'), { signal }),
)
withSignal('stream-pipeline-generator', (signal) =>
  pipeline(
    fs.createReadStream('abort-input'),
    async function* (source: AsyncIterable<Buffer>) {
      yield* source
    },
    fs.createWriteStream('abort-generator'),
    { signal },
  ),
)
withSignal('child-process-spawn', (signal) =>
  waitForClose(cp.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { signal }).on('error', noop)),
)
withSignal(
  'net-listen',
  (signal) =>
    new Promise((resolve) =>
      net
        .createServer()
        .on('close', () => resolve(1))
        .listen({ port: 0, signal }),
    ),
)

withDestroy('fs-read-stream', () => fs.createReadStream('abort-input').resume())
withDestroy('fs-write-stream', () => {
  const stream = fs.createWriteStream('abort-stream')
  stream.write(Buffer.alloc(100_000))
  return stream
})
for (const name of ['createGzip', 'createZstdCompress', 'createGunzip'] as const) {
  withDestroy(`zlib-${name}`, () => {
    const stream = zlib[name]()
    stream.write(Buffer.alloc(100_000))
    return stream
  })
}

const netServer = () => net.createServer((socket) => socket.on('error', noop).resume().write('x'))
const tlsServer = () => tls.createServer({ key, cert }, (socket) => socket.on('error', noop).resume().write('x')).on('tlsClientError', noop)
const handle = (request: any, response: any) => {
  request.on('error', noop)
  response.on('error', noop)
  response.write('x')
  setTimeout(() => response.end(), 2)
}
const tlsOptions = { host, rejectUnauthorized: false }
withDestroy('net-connect', (port?: number) => net.connect(port!, host), netServer)
withDestroy('net-connect-lookup', (port?: number) => net.connect(port!, 'localhost'), netServer)
withDestroy('tls-connect', (port?: number) => tls.connect({ port, ...tlsOptions }), tlsServer)
withDestroy('tls-connect-socket', (port?: number) => tls.connect({ socket: net.connect(port!, host), ...tlsOptions }), tlsServer)
withDestroy(
  'http-request',
  (port?: number) => http.get({ port, host, agent: false }, (response) => response.on('error', noop).resume()),
  () => http.createServer(handle),
)
withDestroy(
  'http2-session',
  (port?: number) => {
    const session = http2.connect(`http://${host}:${port}`)
    session.request().on('error', noop).resume()
    return session
  },
  () => http2.createServer(handle),
)

// Objects that are closed instead of destroyed
const withClose = (name: string, run: (wait: () => unknown) => unknown) => {
  scenarios[name] = {
    setup: prepare,
    async run() {
      for (const wait of moments) await run(wait)
    },
  }
}
withClose('file-handle-during-read', async (wait) => {
  const handle = await promises.open('abort-input')
  const reads = Promise.allSettled([handle.readFile(), handle.stat()])
  await wait()
  await handle.close()
  await reads
})
withClose('file-handle-web-stream', async (wait) => {
  const handle = await promises.open('abort-input')
  const reader = handle.readableWebStream().getReader()
  const read = reader.read()
  await wait()
  await reader.cancel()
  await read
  await handle.close()
})
withClose('file-handle-read-lines', async (wait) => {
  const handle = await promises.open('abort-input')
  const lines = handle.readLines()
  await wait()
  lines.close()
  await handle.close()
})
withClose('fs-dir-during-read', async (wait) => {
  const dir = await promises.opendir('/')
  const read = dir.read()
  await wait()
  await read
  await dir.close()
})
withClose('dgram-socket', async (wait) => {
  const socket = dgram.createSocket('udp4').on('error', noop)
  socket.bind(0, 'localhost')
  await wait()
  const closed = waitForClose(socket)
  socket.close()
  await closed
})
withClose('dns-resolver', async (wait) => {
  const resolver = new dns.Resolver()
  resolver.setServers(['127.0.0.1:9'])
  const done = new Promise((resolve) => resolver.resolve4('a.b', resolve))
  await wait()
  resolver.cancel()
  await done
})
withClose('stream-iterator', async (wait) => {
  const stream = new PassThrough()
  stream.write('a')
  for await (const _ of stream) {
    await wait()
    break
  }
})
