import child_process, { type ChildProcess } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { Worker, MessageChannel, SHARE_ENV } from 'node:worker_threads'
import { expectError, ignoreError, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['worker-out-of-memory']

export const scenarios: Record<string, Scenario> = {}
const { execFile, execFileSync, fork, spawn, spawnSync } = child_process
const node = process.execPath
const isWindows = process.platform === 'win32'
const skip = () => (isWindows ? 'Uses POSIX commands' : undefined)

const extras: Record<string, object> = { plain: {}, signal: { signal: longLivedSignal }, timeout: { timeout: 300_000 } }
const stdios: Record<string, any> = { pipe: 'pipe', ignore: 'ignore', 'extra-pipe': ['ignore', 'pipe', 'pipe', 'pipe'] }
const endings: Record<string, (options: object) => Promise<unknown>> = {
  exit: (options) => waitForClose(resume(spawn('true', [], options))),
  'exit-code': (options) => waitForClose(resume(spawn('false', [], options))),
  kill: async (options) => {
    const child = resume(spawn('sleep', ['100'], options))
    child.kill()
    await waitForClose(child)
  },
  missing: (options) => waitForClose(spawn('./missing', [], options).on('error', noop)),
}
const resume = (child: ChildProcess) => {
  for (const stream of child.stdio) (stream as any)?.on('error', noop).resume?.()
  return child.on('error', noop)
}
for (const [extra, option] of Object.entries(extras)) {
  for (const [stdio, value] of Object.entries(stdios)) {
    for (const [ending, run] of Object.entries(endings)) {
      scenarios[`spawn-${stdio}-${extra}-${ending}`] = { skip, run: () => run({ stdio: value, ...option }) }
    }
  }
}
const processes: Record<string, () => unknown> = {
  'exec-callback': () => new Promise((resolve) => child_process.exec('true', { signal: longLivedSignal, timeout: 300_000 }, resolve)),
  'exec-missing': () => new Promise((resolve) => child_process.exec('./missing', { signal: longLivedSignal }, resolve)),
  'exec-file-missing': () => new Promise((resolve) => execFile('./missing', { signal: longLivedSignal, timeout: 300_000 }, resolve)),
  'exec-file-max-buffer': () => new Promise((resolve) => execFile('echo', ['hello'], { maxBuffer: 1, signal: longLivedSignal }, resolve)),
  'exec-file-timeout': () => new Promise((resolve) => execFile('sleep', ['100'], { timeout: 5, signal: longLivedSignal }, resolve)),
  'spawn-abort': async () => {
    const controller = new AbortController()
    const child = resume(spawn('sleep', ['100'], { signal: controller.signal }))
    controller.abort()
    await waitForClose(child)
  },
  'spawn-aborted': async () => waitForClose(resume(spawn('sleep', ['100'], { signal: AbortSignal.abort() }))),
  'spawn-sync': () => spawnSync('true'),
  'spawn-sync-missing': () => spawnSync('./missing'),
  'spawn-sync-timeout': () => spawnSync('sleep', ['100'], { timeout: 5 }),
  'exec-file-sync': () => execFileSync('true'),
  'exec-file-sync-error': () => expectError(() => execFileSync('false', { stdio: 'ignore' })),
  'spawn-detached-unref': async () => {
    const child = spawn('true', { detached: true, stdio: 'ignore' })
    child.unref()
    await nextEvent(child, 'exit')
  },
  'spawn-inherited-stream': () => waitForClose(spawn('true', { stdio: ['ignore', process.stderr, 'ignore'] })),
  'spawn-kill-stdin-pending': async () => {
    const child = resume(spawn('sleep', ['100']))
    child.stdin!.write('x'.repeat(1_000_000))
    child.kill('SIGKILL')
    await waitForClose(child)
  },
}
for (const [name, run] of Object.entries(processes)) scenarios[`process-${name}`] = { skip, run }

// Waits for 'exit': 'close' is not emitted after the parent disconnects.
const forks: Record<string, (options: child_process.ForkOptions) => Promise<unknown>> = {
  message: async (options) => {
    const child = fork('./child.cjs', options)
    const exit = nextEvent(child, 'exit')
    child.send('hello')
    await nextEvent(child, 'message')
    child.disconnect()
    await exit
  },
  kill: async (options) => {
    const child = fork('./child.cjs', options)
    const exit = nextEvent(child, 'exit')
    child.send('hello')
    child.kill('SIGKILL')
    await exit
  },
  'send-after-disconnect': async (options) => {
    const child = fork('./child.cjs', options).on('error', noop)
    const exit = nextEvent(child, 'exit')
    child.disconnect()
    child.send('hello', noop)
    await exit
  },
  'send-handle': async (options) => {
    const { createServer } = await import('node:net')
    const child = fork('./child.cjs', options)
    const exit = nextEvent(child, 'exit')
    const server = createServer().listen(0, '127.0.0.1')
    await nextEvent(server, 'listening')
    child.send('server', server)
    await nextEvent(child, 'message')
    server.close()
    child.disconnect()
    await exit
  },
}
for (const serialization of ['json', 'advanced'] as const) {
  for (const [name, run] of Object.entries(forks)) {
    scenarios[`fork-${serialization}-${name}`] = {
      setup: () => writeFileSync('child.cjs', 'process.on("message", (message, handle) => { handle?.close(); process.send(message) })'),
      run: () => run({ serialization, execArgv: [], signal: longLivedSignal }),
    }
  }
}

const idle = 'setInterval(() => {}, 1e6); require("node:worker_threads").parentPort.postMessage("ready")'
const worker = (code: string, options = {}) => new Worker(code, { eval: true, ...options }).on('error', noop)
const exited = (value: Worker) => nextEvent(value, 'exit')
const workers: Record<string, () => unknown> = {
  exit: () => exited(worker('')),
  terminate: async () => {
    const value = worker(idle)
    await nextEvent(value, 'message')
    await value.terminate()
  },
  'terminate-immediately': () => worker(idle).terminate(),
  'terminate-busy': async () => {
    const value = worker('require("node:worker_threads").parentPort.postMessage(1); for (;;);')
    await nextEvent(value, 'message')
    await value.terminate()
  },
  'process-exit': () => exited(worker('process.exit(1)')),
  'uncaught-error': () => exited(worker('throw new Error("stop")')),
  'syntax-error': () => exited(worker('{')),
  'missing-file': () => exited(new Worker('./missing.cjs').on('error', noop)),
  'worker-data-transfer': () => {
    const { port1, port2 } = new MessageChannel()
    port1.close()
    return exited(worker('require("node:worker_threads").workerData.close()', { workerData: port2, transferList: [port2] }))
  },
  'stdio-pipes': () => {
    const value = worker('console.log("a"); console.error("b")', { stdin: true, stdout: true, stderr: true })
    value.stdout.resume()
    value.stderr.resume()
    return exited(value)
  },
  'share-env': () => exited(worker('', { env: SHARE_ENV })),
  'resource-limits': () => exited(worker('', { resourceLimits: { maxOldGenerationSizeMb: 50 } })),
  'out-of-memory': () =>
    exited(worker('const a = []; for (;;) a.push(new Array(1e4).fill({}))', { resourceLimits: { maxOldGenerationSizeMb: 10 } })),
  'post-message-pending': async () => {
    const value = worker(idle)
    value.postMessage(new Uint8Array(1000))
    await value.terminate()
  },
  'heap-snapshot': async () => {
    const value = worker(idle)
    await nextEvent(value, 'message')
    const stream = await value.getHeapSnapshot()
    stream.resume()
    await nextEvent(stream, 'end')
    await value.terminate()
  },
  performance: async () => {
    const value = worker(idle)
    await nextEvent(value, 'message')
    value.performance.eventLoopUtilization()
    await value.terminate()
  },
  'broadcast-channel': () =>
    exited(worker('const channel = new (require("node:worker_threads").BroadcastChannel)("a"); channel.postMessage(1); channel.close()')),
  fetch: () => exited(worker('fetch("data:,a").then((response) => response.text())')),
  import: () => exited(worker('import("node:http")')),
  unref: async () => {
    const value = worker('')
    value.unref()
    await exited(value)
  },
}
for (const [name, run] of Object.entries(workers)) scenarios[`worker-${name}`] = { run: () => ignoreError(run) }
scenarios['fork-exec-path'] = { run: () => waitForClose(spawn(node, ['-e', ''], { stdio: 'ignore' })) }
