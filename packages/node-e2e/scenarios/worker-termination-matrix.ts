import { nextEvent } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'
import { Worker } from 'node:worker_threads'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['inspector-session']

// The worker is terminated while it keeps starting these operations. Nothing may stay open in the process.
const operations: Record<string, string> = {
  idle: '',
  'fs-open-close': 'repeat(20, (next) => fs.open(file, (error, fd) => fs.close(fd, next)))',
  'fs-open': 'globalThis.fd = fs.openSync(file)',
  'fs-read-stream-open': 'globalThis.stream = fs.createReadStream(file, { highWaterMark: 1 }).once("data", () => stream.pause())',
  'fs-promises-open-handle': 'fs.promises.open(file).then((handle) => (globalThis.handle = handle))',
  'fs-opendir': 'repeat(20, (next) => fs.opendir(".", (error, dir) => dir.close(next)))',
  'fs-read-file': 'repeat(20, (next) => fs.readFile(file, next))',
  'fs-read-stream': 'repeat(20, (next) => fs.createReadStream(file).resume().on("close", next))',
  'fs-readdir': 'repeat(20, (next) => fs.readdir("/", { withFileTypes: true }, next))',
  'fs-copy-file': 'repeat(5, (next) => fs.copyFile(file, "copy-" + threadId, next))',
  'fs-watch': 'for (let i = 0; i < 5; i++) fs.watch(".", () => {})',
  'fs-watch-recursive': 'fs.watch(".", { recursive: true }, () => {})',
  'fs-watch-file': 'fs.watchFile(file, () => {})',
  'fs-promises-open': 'repeat(20, (next) => fs.promises.open(file).then((handle) => handle.close()).then(next))',
  'fs-promises-opendir': 'repeat(20, (next) => fs.promises.opendir(".").then((dir) => dir.close()).then(next))',
  'fs-promises-read-file': 'repeat(20, (next) => fs.promises.readFile(file).then(next))',
  'child-process-exec': 'repeat(3, (next) => require("child_process").exec("exit 0", next))',
  'net-connections': `const net = require("net")
    const server = net.createServer((socket) => socket.on("error", noop).end("x")).listen(0, "127.0.0.1", () => {
      repeat(5, (next) => net.connect(server.address().port, "127.0.0.1").on("error", noop).resume().on("close", next))
    })`,
  'http-requests': `const http = require("http")
    const server = http.createServer((request, response) => response.end("x")).listen(0, "127.0.0.1", () => {
      repeat(5, (next) => http.get({ host: "127.0.0.1", port: server.address().port }, (response) => response.resume().on("end", next)).on("error", noop))
    })`,
  'http2-requests': `const http2 = require("http2")
    const server = http2.createServer((request, response) => response.end("x")).listen(0, "127.0.0.1", () => {
      const session = http2.connect("http://127.0.0.1:" + server.address().port).on("error", noop)
      repeat(5, (next) => session.request().on("error", noop).resume().on("close", next))
    })`,
  'dns-lookup': 'repeat(5, (next) => require("dns").lookup("localhost", next))',
  'dns-resolver': `for (let i = 0; i < 5; i++) {
      const resolver = new (require("dns").Resolver)()
      resolver.setServers(["127.0.0.1:9"])
      resolver.resolve4("a.b", noop)
    }`,
  'dgram-socket': 'for (let i = 0; i < 5; i++) require("dgram").createSocket("udp4").bind(0)',
  'zlib-gzip': 'repeat(5, (next) => require("zlib").gzip(Buffer.alloc(50_000), next))',
  'zlib-brotli': 'repeat(2, (next) => require("zlib").brotliCompress(Buffer.alloc(50_000), next))',
  'crypto-pbkdf2': 'repeat(5, (next) => require("crypto").pbkdf2("a", "b", 500, 64, "sha512", next))',
  'crypto-random-bytes': 'repeat(5, (next) => require("crypto").randomBytes(50_000, next))',
  'web-crypto-digest': 'repeat(5, (next) => crypto.subtle.digest("SHA-256", new Uint8Array(50_000)).then(next))',
  'sqlite-database': `const { DatabaseSync } = require("node:sqlite")
    globalThis.database = new DatabaseSync("worker.db")
    globalThis.iterator = database.prepare("select 1 union select 2").iterate()
    iterator.next()`,
  'message-channels': `const { MessageChannel } = require("worker_threads")
    for (let i = 0; i < 20; i++) {
      const { port1, port2 } = new MessageChannel()
      port1.postMessage(new ArrayBuffer(1000))
      port2.on("message", noop)
    }`,
  'broadcast-channels': 'for (let i = 0; i < 5; i++) new BroadcastChannel("termination").onmessage = noop',
  'nested-worker': 'new (require("worker_threads").Worker)("setInterval(() => {}, 1000)", { eval: true })',
  'inspector-session': `globalThis.session = new (require("inspector").Session)()
    session.connect()
    session.post("Runtime.enable")
    session.post("Debugger.enable")`,
  'vm-contexts': 'globalThis.contexts = [1, 2, 3].map(() => require("vm").createContext())',
  'wasm-compile': 'repeat(5, (next) => WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(next))',
}

const prelude = `const fs = require("fs")
const { parentPort, threadId } = require("worker_threads")
const file = "/proc/self/cmdline"
const noop = () => {}
// setImmediate gives the message and the termination a chance to run.
const repeat = (count, start) => {
  const next = () => setImmediate(start, next)
  for (let i = 0; i < count; i++) start(next)
}
`

export const scenarios: Record<string, Scenario> = Object.fromEntries(
  Object.entries(operations).map(([name, source]) => [
    name,
    {
      skip: () => (process.platform === 'linux' ? undefined : 'uses /proc'),
      async run() {
        const worker = new Worker(`${prelude}${source}\nsetTimeout(() => parentPort.postMessage(1), 2)\nsetInterval(noop, 1000)`, {
          eval: true,
        })
        await nextEvent(worker, 'message')
        await worker.terminate()
      },
    },
  ]),
)

scenarios['busy-loop'] = {
  async run() {
    const worker = new Worker('while (true);', { eval: true })
    await nextEvent(worker, 'online')
    await worker.terminate()
  },
}
scenarios['before-start'] = {
  run: () => new Worker('', { eval: true }).terminate(),
}
