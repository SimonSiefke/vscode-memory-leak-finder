import { spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { analyzeDirectory, formatMarkdown } from './analyzeIpcCodecCost.ts'
import {
  createInstrumentedOverlay,
  formatCommandsMarkdown,
  readStatsExpression,
  summarizeCommands,
  type ProcessStats,
} from './ipcCodecInstrumentation.ts'

/**
 * Launches a VS Code dev build (`out/`, unminified) with every process paused
 * on its first line, starts a high-frequency sampling profiler in each before
 * any of its code runs, records a fixed window from launch, and writes one
 * `<run>.<process>.cpuprofile` per process. Then attributes samples to IPC
 * encode/decode via analyzeIpcCodecCost.
 *
 * Processes: main, renderer (workbench page), sharedProcess, extHost, ptyHost.
 *
 * Usage:
 *   xvfb-run -a node src/measureIpcCodecCost.ts --vscode-path <repo> --runs 10 --out <dir>
 *
 * With `--instrument`, runs an overlay copy of the checkout whose codec
 * modules record per-command encode/decode time (see ipcCodecInstrumentation).
 * The instrumentation adds overhead, so do not compare its CPU profiles with
 * uninstrumented runs.
 */

export interface Options {
  readonly vscodePath: string
  readonly outDir: string
  readonly runs: number
  readonly durationMs: number
  readonly samplingIntervalUs: number
  readonly workspace?: string | undefined
  readonly label: string
  readonly instrument: boolean
  /** First run number; lets a shell loop interleave variants into the same output directory. */
  readonly startIndex: number
  /** App directory to launch; the checkout itself or an instrumented overlay. */
  readonly appPath?: string | undefined
}

export const parseArgs = (argv: readonly string[]): Options => {
  const get = (name: string): string | undefined => {
    const index = argv.indexOf(name)
    return index === -1 ? undefined : argv[index + 1]
  }
  const vscodePath = get('--vscode-path')
  if (!vscodePath) {
    throw new Error('--vscode-path is required')
  }
  const label = get('--label') ?? 'run'
  return {
    durationMs: Number(get('--duration') ?? 20_000),
    instrument: argv.includes('--instrument'),
    label,
    outDir: resolve(get('--out') ?? join(tmpdir(), `ipc-codec-cost-${label}-${Date.now()}`)),
    runs: Number(get('--runs') ?? 5),
    samplingIntervalUs: Number(get('--sampling-interval') ?? 100),
    startIndex: Number(get('--start-index') ?? 1),
    vscodePath: resolve(vscodePath),
    workspace: get('--workspace'),
  }
}

const getFreePort = async (): Promise<number> => {
  return new Promise((resolvePort, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => {
        if (address && typeof address === 'object') {
          resolvePort(address.port)
        } else {
          reject(new Error('no port'))
        }
      })
    })
  })
}

const debug = (...args: unknown[]): void => {
  if (process.env.IPC_CODEC_DEBUG) {
    console.error('[debug]', ...args)
  }
}

type Listener = (params: any, sessionId?: string) => void

/** Minimal CDP client with flat-session support. */
class Cdp {
  private nextId = 1
  private readonly pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void; method: string }>()
  private readonly listeners = new Map<string, Listener[]>()

  private readonly socket: WebSocket

  private constructor(socket: WebSocket) {
    this.socket = socket
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data))
      if (message.id !== undefined) {
        const entry = this.pending.get(message.id)
        if (entry) {
          this.pending.delete(message.id)
          if (message.error) {
            entry.reject(new Error(`${entry.method}: ${message.error.message}`))
          } else {
            entry.resolve(message.result)
          }
        }
        return
      }
      for (const listener of this.listeners.get(message.method) ?? []) {
        listener(message.params, message.sessionId)
      }
    })
    socket.addEventListener('error', (event: any) => debug('socket error', event?.message ?? event?.error))
    socket.addEventListener('close', (event) => {
      debug('socket close', socket.url, event.code, event.reason)
      for (const entry of this.pending.values()) {
        entry.reject(new Error(`${entry.method}: socket closed`))
      }
      this.pending.clear()
    })
  }

  static async connect(url: string): Promise<Cdp> {
    const socket = new WebSocket(url)
    await new Promise<void>((resolveOpen, reject) => {
      socket.addEventListener('open', () => resolveOpen(), { once: true })
      socket.addEventListener('error', () => reject(new Error(`cannot connect ${url}`)), { once: true })
    })
    return new Cdp(socket)
  }

  send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = this.nextId++
    this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    return new Promise((resolveSend, reject) => {
      this.pending.set(id, { method, reject, resolve: resolveSend })
    })
  }

  on(method: string, listener: Listener): void {
    const list = this.listeners.get(method) ?? []
    list.push(listener)
    this.listeners.set(method, list)
  }

  close(): void {
    this.socket.close()
  }
}

const fetchJson = async (url: string): Promise<any> => {
  const response = await fetch(url)
  return response.json()
}

const pollJson = async (url: string, timeoutMs: number, isDone: () => boolean): Promise<any | undefined> => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline && !isDone()) {
    try {
      return await fetchJson(url)
    } catch {
      await sleep(10)
    }
  }
  return undefined
}

interface ProfiledTarget {
  readonly name: string
  readonly cdp: Cdp
  readonly sessionId?: string
}

/**
 * Node inspector launched with --inspect-brk: start profiling before
 * releasing it, so the profile covers the process from its first line.
 */
const attachPausedNode = async (
  name: string,
  port: number,
  samplingIntervalUs: number,
  timeoutMs: number,
  isDone: () => boolean,
): Promise<ProfiledTarget | undefined> => {
  const list = await pollJson(`http://127.0.0.1:${port}/json/list`, timeoutMs, isDone)
  const url = list?.[0]?.webSocketDebuggerUrl
  if (!url) {
    return undefined
  }
  const cdp = await Cdp.connect(url)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: samplingIntervalUs })
  await cdp.send('Profiler.start')
  // --inspect-brk pauses on the first statement once a debugger is enabled; resume it.
  debug('attached node', name, port)
  cdp.on('Debugger.paused', (params) => {
    debug('paused', name, params.reason, params.callFrames?.[0]?.url)
    void cdp
      .send('Debugger.resume')
      .then(() => cdp.send('Debugger.disable'))
      .catch(() => {})
  })
  await cdp.send('Debugger.enable')
  await cdp.send('Runtime.runIfWaitingForDebugger')
  return { cdp, name }
}

/**
 * Chromium browser endpoint with auto-attach + waitForDebuggerOnStart: every
 * new page pauses until we start its profiler. We keep all page sessions and
 * pick the workbench one at the end (its url is not known at attach time).
 */
const attachBrowser = async (
  port: number,
  samplingIntervalUs: number,
  timeoutMs: number,
  isDone: () => boolean,
): Promise<{ cdp: Cdp; pages: string[] } | undefined> => {
  const version = await pollJson(`http://127.0.0.1:${port}/json/version`, timeoutMs, isDone)
  const url = version?.webSocketDebuggerUrl
  if (!url) {
    return undefined
  }
  const cdp = await Cdp.connect(url)
  const pages: string[] = []
  cdp.on('Target.attachedToTarget', (params) => {
    const { sessionId, targetInfo } = params
    const run = async (): Promise<void> => {
      // A paused, not-yet-running renderer only answers once released, so we
      // must not await between commands. CDP executes them in order per
      // session, so the profiler still starts before the first script runs.
      const pending: Promise<unknown>[] = []
      if (targetInfo.type === 'page') {
        pending.push(cdp.send('Profiler.enable', {}, sessionId))
        pending.push(cdp.send('Profiler.setSamplingInterval', { interval: samplingIntervalUs }, sessionId))
        pending.push(cdp.send('Profiler.start', {}, sessionId))
        pages.push(sessionId)
      }
      pending.push(cdp.send('Runtime.runIfWaitingForDebugger', {}, sessionId))
      await Promise.all(pending)
    }
    debug('attachedToTarget', targetInfo.type, targetInfo.url, params.waitingForDebugger)
    run().catch((error) => debug('attach failed', targetInfo.type, String(error)))
  })
  await cdp.send('Target.setAutoAttach', { autoAttach: true, flatten: true, waitForDebuggerOnStart: true })
  return { cdp, pages }
}

const createWorkspace = async (root: string): Promise<{ folder: string; file: string }> => {
  const folder = join(root, 'workspace')
  await mkdir(join(folder, 'src'), { recursive: true })
  await writeFile(join(folder, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', type: 'module' }, null, 2) + '\n')
  await writeFile(join(folder, 'README.md'), '# Fixture\n\nWorkspace used for IPC codec cost measurements.\n')
  const lines: string[] = []
  for (let i = 0; i < 200; i++) {
    lines.push(`export const value${i} = (input: number): number => input * ${i} + ${i % 7}`)
  }
  await writeFile(join(folder, 'src', 'index.ts'), lines.join('\n') + '\n')
  return { file: join(folder, 'src', 'index.ts'), folder }
}

const killTree = (child: ChildProcess): void => {
  if (child.pid === undefined) {
    return
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    // already gone
  }
}

const getRendererMarks = `(() => {
  const marks = typeof performance?.getEntriesByType === 'function' ? performance.getEntriesByType('mark') : []
  return { href: location.href, marks: marks.filter(m => m.name.startsWith('code/')).map(m => [m.name, Math.round(m.startTime)]) }
})()`

export const runOnce = async (options: Options, runId: string): Promise<{ written: string[]; meta: object }> => {
  const scratch = await mkdtemp(join(tmpdir(), 'ipc-codec-cost-'))
  const { file, folder } = options.workspace ? { file: undefined, folder: options.workspace } : await createWorkspace(scratch)
  const [portMain, portRenderer, portExtHost, portShared, portPty] = await Promise.all([
    getFreePort(),
    getFreePort(),
    getFreePort(),
    getFreePort(),
    getFreePort(),
  ])
  const appPath = options.appPath ?? options.vscodePath
  const electron = join(options.vscodePath, '.build', 'electron', 'code-oss')
  const args = [
    appPath,
    '--disable-extension=vscode.vscode-api-tests',
    `--inspect-brk=${portMain}`,
    `--remote-debugging-port=${portRenderer}`,
    `--inspect-brk-extensions=${portExtHost}`,
    `--inspect-brk-sharedprocess=${portShared}`,
    `--inspect-brk-ptyhost=${portPty}`,
    `--user-data-dir=${join(scratch, 'user-data')}`,
    `--extensions-dir=${join(scratch, 'extensions')}`,
    '--skip-welcome',
    '--skip-release-notes',
    '--disable-workspace-trust',
    '--disable-telemetry',
    // matches launch-worker GetVsCodeArgs; the setuid sandbox helper is not root-owned in dev builds
    '--no-sandbox',
    '--new-window',
    folder,
    ...(file ? [file] : []),
  ]
  const startedAt = Date.now()
  const child = spawn(electron, args, {
    cwd: appPath,
    detached: true,
    env: {
      ...process.env,
      ELECTRON_ENABLE_LOGGING: '1',
      NODE_ENV: 'development',
      VSCODE_CLI: '1',
      VSCODE_DEV: '1',
      VSCODE_SKIP_PRELAUNCH: '1',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let stderr = ''
  child.stderr?.on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-2_000_000)
  })
  let exited = false
  child.on('exit', () => {
    exited = true
  })

  const deadline = startedAt + options.durationMs
  const isDone = (): boolean => exited || Date.now() > deadline
  const remaining = (): number => Math.max(0, deadline - Date.now())

  const main = await attachPausedNode('main', portMain, options.samplingIntervalUs, 15_000, isDone)
  if (!main) {
    killTree(child)
    throw new Error(`could not attach to main process\n${stderr}`)
  }
  const [browser, ...utilities] = await Promise.all([
    attachBrowser(portRenderer, options.samplingIntervalUs, remaining(), isDone),
    attachPausedNode('sharedProcess', portShared, options.samplingIntervalUs, remaining(), isDone),
    attachPausedNode('extHost', portExtHost, options.samplingIntervalUs, remaining(), isDone),
    attachPausedNode('ptyHost', portPty, options.samplingIntervalUs, remaining(), isDone),
  ])

  await sleep(remaining())
  if (exited) {
    throw new Error(`VS Code exited early\n${stderr}`)
  }

  const written: string[] = []
  const missing: string[] = []
  const save = async (name: string, cdp: Cdp, sessionId?: string): Promise<void> => {
    if (options.instrument) {
      const { result } = await cdp.send('Runtime.evaluate', { expression: readStatsExpression, returnByValue: true }, sessionId)
      const statsPath = join(options.outDir, `${runId}.${name}.ipc-stats.json`)
      await writeFile(statsPath, typeof result?.value === 'string' ? result.value : 'null')
    }
    const { profile } = await cdp.send('Profiler.stop', {}, sessionId)
    const path = join(options.outDir, `${runId}.${name}.cpuprofile`)
    await writeFile(path, JSON.stringify(profile))
    written.push(path)
  }

  await save('main', main.cdp)
  const names = ['sharedProcess', 'extHost', 'ptyHost']
  for (let i = 0; i < utilities.length; i++) {
    const target = utilities[i]
    if (target) {
      await save(target.name, target.cdp)
    } else {
      missing.push(names[i])
    }
  }
  let rendererInfo: any
  if (browser) {
    for (const sessionId of browser.pages) {
      try {
        const { result } = await browser.cdp.send('Runtime.evaluate', { expression: getRendererMarks, returnByValue: true }, sessionId)
        const info = result?.value
        if (typeof info?.href === 'string' && /workbench(-dev)?\.html/.test(info.href)) {
          rendererInfo = info
          await save('renderer', browser.cdp, sessionId)
        } else {
          await browser.cdp.send('Profiler.stop', {}, sessionId)
        }
      } catch {
        // page went away
      }
    }
  }
  if (!rendererInfo) {
    missing.push('renderer')
  }

  await writeFile(join(options.outDir, `${runId}.stderr.log`), stderr)

  for (const target of [main, ...utilities]) {
    target?.cdp.close()
  }
  browser?.cdp.close()
  killTree(child)
  await sleep(500)
  await rm(scratch, { force: true, recursive: true })

  return {
    meta: {
      durationMs: options.durationMs,
      missing,
      rendererMarks: rendererInfo?.marks ?? [],
      runId,
      samplingIntervalUs: options.samplingIntervalUs,
    },
    written,
  }
}

const main = async (): Promise<void> => {
  const parsed = parseArgs(process.argv.slice(2))
  await mkdir(parsed.outDir, { recursive: true })
  let overlay: string | undefined
  if (parsed.instrument) {
    overlay = await createInstrumentedOverlay(parsed.vscodePath, join(tmpdir(), `ipc-codec-overlay-${parsed.label}-${process.pid}`))
    console.error(`instrumented overlay: ${overlay}`)
  }
  const options: Options = { ...parsed, appPath: overlay }
  const metas: object[] = []
  for (let i = 0; i < options.runs; i++) {
    const runId = `${options.label}-${String(options.startIndex + i).padStart(2, '0')}`
    const { meta, written } = await runOnce(options, runId)
    metas.push(meta)
    console.error(
      `[${runId}] wrote ${written.length} profiles${(meta as any).missing.length ? `, missing: ${(meta as any).missing.join(', ')}` : ''}`,
    )
  }
  // Append to an existing runs.json so interleaved single-run invocations accumulate.
  let previousRuns: object[] = []
  try {
    previousRuns = JSON.parse(await readFile(join(options.outDir, 'runs.json'), 'utf8')).runs ?? []
  } catch {
    // first invocation
  }
  const metaIds = new Set((metas as { runId: string }[]).map((meta) => meta.runId))
  const allRuns = [...(previousRuns as { runId: string }[]).filter((meta) => !metaIds.has(meta.runId)), ...metas]
  await writeFile(join(options.outDir, 'runs.json'), JSON.stringify({ options, runs: allRuns }, null, 2) + '\n')
  const { costsByRun, summary } = await analyzeDirectory(options.outDir)
  let markdown = formatMarkdown(summary, `IPC codec cost: ${options.label}`)
  if (options.instrument) {
    const statsByRun: ProcessStats[][] = []
    const errors = new Set<string>()
    for (const meta of allRuns as { runId: string }[]) {
      const processes: ProcessStats[] = []
      for (const name of ['main', 'renderer', 'sharedProcess', 'extHost', 'ptyHost']) {
        try {
          const stats = JSON.parse(await readFile(join(options.outDir, `${meta.runId}.${name}.ipc-stats.json`), 'utf8'))
          if (stats) {
            processes.push(stats)
            for (const error of stats.errors ?? []) {
              errors.add(`${name}: ${error}`)
            }
          }
        } catch {
          // process not captured in this run
        }
      }
      statsByRun.push(processes)
    }
    const rows = summarizeCommands(statsByRun)
    await writeFile(join(options.outDir, 'commands.json'), JSON.stringify(rows, null, 2) + '\n')
    markdown += '\n' + formatCommandsMarkdown(rows, statsByRun.length)
    if (errors.size > 0) {
      markdown += `\nInstrumentation errors: ${[...errors].join('; ')}\n`
    }
    await rm(overlay!, { force: true, recursive: true })
  }
  await writeFile(join(options.outDir, 'summary.json'), JSON.stringify({ perRun: Object.fromEntries(costsByRun), summary }, null, 2) + '\n')
  await writeFile(join(options.outDir, 'summary.md'), markdown)
  process.stdout.write(markdown)
  console.error(`\nOutput: ${options.outDir}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main()
}
