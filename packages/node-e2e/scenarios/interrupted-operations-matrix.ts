import dns from 'node:dns'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import { join } from 'node:path'
import readline from 'node:readline'
import { PassThrough } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { listen, nextEvent, longLivedSignal as signal, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}

// A for await loop over lines that ends early, while the input stream stays open
for (const [name, options] of Object.entries({ 'readline-loop': {}, 'readline-loop-signal': { signal } })) {
  const input = new PassThrough().setMaxListeners(0)
  scenarios[name] = {
    async run() {
      const lines = readline.createInterface({ input, ...options })
      const loop = (async () => {
        for await (const _ of lines) break
      })()
      input.write('a\n')
      await loop
      input.read()
    },
  }
}

// Lookups of the same name share one request. The first callback throws, the second one belongs to a connection.
let server: net.Server
let port = 0
scenarios['dns-lookup-callback-throws'] = {
  async setup() {
    server = net.createServer((socket) => socket.on('error', noop).resume().end())
    port = await listen(server)
  },
  async run() {
    const caught = new Promise((resolve) => process.setUncaughtExceptionCaptureCallback(resolve))
    dns.lookup('localhost', { family: 4, hints: 0 }, () => {
      throw new Error('stop')
    })
    net.connect({ port, host: 'localhost', family: 4, autoSelectFamily: false }).on('error', noop).resume()
    await caught
    process.setUncaughtExceptionCaptureCallback(null)
  },
  teardown: () => void server.close(),
}

// Pipelines into web streams that can't be written to
const webStreams: Record<string, () => Promise<WritableStream>> = {
  locked: async () => {
    const stream = new WritableStream()
    stream.getWriter()
    return stream
  },
  closed: async () => {
    const stream = new WritableStream()
    await stream.close()
    return stream
  },
}
for (const [name, create] of Object.entries(webStreams)) {
  scenarios[`pipeline-${name}-web-stream`] = {
    async run() {
      const source = fs.createReadStream(process.execPath, { end: 1000 }).on('error', noop)
      const destination = await create()
      // Some versions reject an internal promise and never finish the pipeline.
      const listeners = process.listeners('unhandledRejection')
      process.removeAllListeners('unhandledRejection').on('unhandledRejection', noop)
      const done = pipeline(source, destination).catch(noop)
      await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 50))])
      process.off('unhandledRejection', noop)
      for (const listener of listeners) process.on('unhandledRejection', listener)
    },
  }
}

// The virtual file system and everything loaded from it
let vfs: any
const vfsScenario = (name: string, run: () => unknown) => {
  scenarios[`vfs-${name}`] = {
    async skip() {
      try {
        vfs = (await import('node:vfs' as string)).default
      } catch {
        return 'node:vfs is not supported'
      }
      return undefined
    },
    run,
  }
}
const require = createRequire(import.meta.url)
const withMountedFile = async (file: string, source: string, use: (path: string) => unknown) => {
  const files = vfs.create()
  files.writeFileSync(`/${file}`, source)
  files.mount()
  try {
    await use(join(files.mountPoint, file))
  } finally {
    files.unmount()
  }
}
vfsScenario('mount', () => withMountedFile('a.js', '', noop))
vfsScenario('require', () => withMountedFile('a.js', 'module.exports = class FromVfs {}', require))
vfsScenario('import', () => withMountedFile('a.mjs', 'export default class FromVfs {}', (path) => import(pathToFileURL(path).href)))
vfsScenario('watch-close', () => {
  const files = vfs.create()
  files.writeFileSync('/a', '')
  files.watch('/a', { signal }).close()
})
vfsScenario('promises-watch-return', async () => {
  const files = vfs.create()
  files.writeFileSync('/a', '')
  await files.promises.watch('/a', { signal }).return()
})

// A source stream that stays in use when its destination is gone
scenarios['pipe-to-destroyed-stream'] = {
  async run() {
    const source = new PassThrough()
    const destination = new PassThrough().on('error', noop)
    source.pipe(destination)
    destination.destroy()
    await nextEvent(destination, 'close')
    source.end('a')
    source.resume()
    await nextEvent(source, 'end')
  },
}
scenarios['vm-script-timeout'] = {
  run() {
    try {
      vm.runInNewContext('while (true);', {}, { timeout: 2 })
    } catch {}
  },
}
