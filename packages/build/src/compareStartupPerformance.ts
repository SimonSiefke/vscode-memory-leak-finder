// Compares VS Code startup performance across commits (or prebuilt packages).
//
// For each commit, the script bundles the client with the production esbuild
// pipeline (minified, mangled, NLS) in a dedicated VS Code worktree, grafts the
// bundle onto a base package (hardlinked copy, updated product.json checksums)
// and then launches all builds in interleaved order (A B C A B C ...) so drift of
// the machine affects every build equally. Every launch records the renderer
// `code/*` performance marks and a renderer CPU profile until VS Code's startup
// profiler marker is removed (LifecyclePhase.Eventually + installed extensions
// registered). Results are summarized as medians.
//
// Usage:
//   node packages/build/src/compareStartupPerformance.ts \
//     --bundle-worktree ~/vscode.worktrees/bundle \   (VS Code worktree with dependencies installed)
//     --base-package ../VSCode-linux-x64 \           (packaged build used for everything except resources/app/out)
//     --commit main=<sha> --commit fix=<sha> \       (or --build label=/path/to/VSCode-linux-x64 for prebuilt packages)
//     --output .vscode-startup-comparison/<name> --samples 15 [--cached-data] [--keep-profiles] [--folder /path/to/open]
//     [--builds-dir /path]                           (where commit builds are kept for reuse, by default <output>/builds)
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { cpus, release } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { Inspector } from './parts/StartupProfiles/Inspector.ts'

const execFileAsync = promisify(execFile)

export interface BuildSpec {
  readonly label: string
  readonly commit?: string
  readonly packagePath?: string
}

export interface Options {
  readonly baseline: string
  readonly basePackage: string
  readonly builds: readonly BuildSpec[]
  readonly bundleWorktree: string
  /** Where builds of commits are kept, by commit, for reuse across sessions. */
  readonly buildsDir: string
  readonly cachedData: boolean
  /** Folder to open; otherwise an empty window (in which e.g. the secondary side bar stays hidden by default). */
  readonly folder: string
  readonly keepProfiles: boolean
  readonly output: string
  readonly samples: number
  readonly samplingIntervalUs: number
  readonly topFunctions: number
}

export interface CpuProfileNode {
  readonly id: number
  readonly callFrame: { readonly functionName: string; readonly url: string; readonly lineNumber: number; readonly columnNumber: number }
  readonly children?: readonly number[]
}

export interface CpuProfile {
  readonly nodes: readonly CpuProfileNode[]
  readonly startTime: number
  readonly endTime: number
  readonly samples: readonly number[]
  readonly timeDeltas: readonly number[]
}

export interface RunResult {
  readonly label: string
  readonly run: number
  readonly marks: Record<string, number>
  readonly metrics: Record<string, number>
  readonly selfTime: Record<string, number>
  readonly error?: string
}

export const markNames = [
  'code/didStartRenderer',
  'code/didLoadWorkbenchMain',
  'code/willStartWorkbench',
  'code/didStartWorkbench',
  'code/LifecyclePhase/Ready',
  'code/LifecyclePhase/Restored',
  'code/LifecyclePhase/Eventually',
] as const

const parseList = (argv: readonly string[], name: string): string[] => {
  const values: string[] = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === name && i + 1 < argv.length) values.push(argv[++i])
  }
  return values
}

const parseLabeled = (value: string, flag: string): [string, string] => {
  const index = value.indexOf('=')
  if (index <= 0) throw new Error(`${flag} expects label=value, got ${value}`)
  return [value.slice(0, index), value.slice(index + 1)]
}

export const parseOptions = (argv: readonly string[]): Options => {
  const get = (name: string, defaultValue = ''): string => {
    const index = argv.lastIndexOf(name)
    return index === -1 || index + 1 >= argv.length ? defaultValue : argv[index + 1]
  }
  const builds: BuildSpec[] = [
    ...parseList(argv, '--commit').map((value) => {
      const [label, commit] = parseLabeled(value, '--commit')
      return { label, commit }
    }),
    ...parseList(argv, '--build').map((value) => {
      const [label, packagePath] = parseLabeled(value, '--build')
      return { label, packagePath: resolve(packagePath) }
    }),
  ]
  if (builds.length === 0) throw new Error('Pass at least one --commit label=sha or --build label=/path/to/package')
  const labels = new Set(builds.map((build) => build.label))
  if (labels.size !== builds.length) throw new Error('Build labels must be unique')
  const options: Options = {
    baseline: get('--baseline', builds[0].label),
    basePackage: get('--base-package') && resolve(get('--base-package')),
    builds,
    bundleWorktree: get('--bundle-worktree') && resolve(get('--bundle-worktree')),
    buildsDir: resolve(get('--builds-dir') || join(get('--output', '.vscode-startup-comparison'), 'builds')),
    cachedData: argv.includes('--cached-data'),
    folder: get('--folder') && resolve(get('--folder')),
    keepProfiles: argv.includes('--keep-profiles'),
    output: resolve(get('--output', '.vscode-startup-comparison')),
    samples: Number(get('--samples', '10')),
    samplingIntervalUs: Number(get('--sampling-interval', '500')),
    topFunctions: Number(get('--top', '40')),
  }
  if (builds.some((build) => build.commit) && (!options.bundleWorktree || !options.basePackage)) {
    throw new Error('--commit requires --bundle-worktree and --base-package')
  }
  if (!labels.has(options.baseline)) throw new Error(`Unknown --baseline ${options.baseline}`)
  if (!Number.isInteger(options.samples) || options.samples < 1) throw new Error('--samples must be a positive integer')
  return options
}

/** Resolves the Node.js binary pinned by a VS Code checkout's .nvmrc (falls back to the current one). */
export const getPinnedNode = async (repoPath: string): Promise<string> => {
  try {
    const version = (await readFile(join(repoPath, '.nvmrc'), 'utf8')).trim().replace(/^v/, '')
    const nvmDir = process.env.NVM_DIR || join(process.env.HOME || '', '.nvm')
    const candidate = join(nvmDir, 'versions', 'node', `v${version}`, 'bin', 'node')
    if (await pathExists(candidate)) return candidate
  } catch {}
  return process.execPath
}

const run = async (command: string, args: readonly string[], cwd: string): Promise<void> => {
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit' })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolvePromise() : reject(new Error(`${command} ${args.join(' ')} exited with ${code}`))))
  })
}

const git = async (cwd: string, ...args: string[]): Promise<string> => {
  const { stdout } = await execFileAsync('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 })
  return stdout.trim()
}

const pathExists = async (path: string): Promise<boolean> => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

const checksum = async (path: string): Promise<string> =>
  createHash('sha256')
    .update(await readFile(path))
    .digest('base64')
    .replace(/=+$/, '')

/** Builds the minified desktop client of `commit` and grafts it onto a hardlinked copy of the base package. */
export const prepareCommitBuild = async (options: Options, build: BuildSpec): Promise<string> => {
  const sha = await git(options.bundleWorktree, 'rev-parse', `${build.commit}^{commit}`)
  const destination = join(options.buildsDir, sha.slice(0, 12))
  const executable = join(destination, 'code-oss')
  if (await pathExists(join(destination, '.complete'))) return destination
  const status = await git(options.bundleWorktree, 'status', '--porcelain', '--untracked-files=no')
  if (status) throw new Error(`Bundle worktree ${options.bundleWorktree} has local changes:\n${status}`)
  await git(options.bundleWorktree, 'checkout', '--detach', sha)
  const outDir = 'out-vscode-min'
  await rm(join(options.bundleWorktree, outDir), { recursive: true, force: true })
  console.log(`[startup-comparison] bundling ${build.label} (${sha.slice(0, 12)})`)
  await run(
    await getPinnedNode(options.bundleWorktree),
    ['build/next/index.ts', 'bundle', '--out', outDir, '--target', 'desktop', '--minify', '--mangle-privates', '--nls'],
    options.bundleWorktree,
  )
  await rm(destination, { recursive: true, force: true })
  await mkdir(options.buildsDir, { recursive: true })
  // Hardlinks keep the copy cheap; files that change are replaced, never written in place.
  await execFileAsync('cp', ['-al', options.basePackage, destination])
  const appOut = join(destination, 'resources', 'app', 'out')
  await rm(appOut, { recursive: true, force: true })
  // Same layout as the package task (source maps stay next to the bundles, as in local packages).
  await cp(join(options.bundleWorktree, outDir), appOut, { recursive: true })
  const productPath = join(destination, 'resources', 'app', 'product.json')
  const product = JSON.parse(await readFile(productPath, 'utf8'))
  for (const file of Object.keys(product.checksums || {})) {
    const path = join(appOut, file)
    if (await pathExists(path)) product.checksums[file] = await checksum(path)
  }
  product.commit = sha
  await writeFile(productPath + '.tmp', JSON.stringify(product, null, '\t'))
  await rename(productPath + '.tmp', productPath)
  if (!(await pathExists(executable))) throw new Error(`Missing ${executable}`)
  await writeFile(join(destination, '.complete'), sha + '\n')
  return destination
}

const freePort = async (): Promise<number> => {
  const server = createServer()
  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolvePromise)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No free port')
  await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()))
  return address.port
}

const frameKey = (frame: CpuProfileNode['callFrame']): string => {
  if (!frame.url) return frame.functionName || '(anonymous)'
  return `${frame.functionName || '(anonymous)'} ${basename(frame.url)}:${frame.lineNumber + 1}:${frame.columnNumber + 1}`
}

/** Computes self time per function and busy (non-idle) time up to the given profile-relative boundaries. */
export const analyzeProfile = (
  profile: CpuProfile,
  boundariesMs: Record<string, number>,
): { selfTime: Record<string, number>; busy: Record<string, number> } => {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]))
  const selfTime: Record<string, number> = {}
  const busy: Record<string, number> = Object.fromEntries(Object.keys(boundariesMs).map((key) => [key, 0]))
  let time = 0
  for (let i = 0; i < profile.samples.length; i++) {
    const delta = (profile.timeDeltas[i + 1] ?? 0) / 1000
    const node = nodes.get(profile.samples[i])
    time += (profile.timeDeltas[i] ?? 0) / 1000
    if (!node) continue
    const name = node.callFrame.functionName
    if (name === '(idle)') continue
    const key = frameKey(node.callFrame)
    selfTime[key] = (selfTime[key] || 0) + delta
    for (const [boundary, end] of Object.entries(boundariesMs)) {
      if (time <= end) busy[boundary] += delta
    }
  }
  return { selfTime, busy }
}

const writeSettings = async (userDataDir: string): Promise<void> => {
  await mkdir(join(userDataDir, 'User'), { recursive: true })
  await writeFile(
    join(userDataDir, 'User', 'settings.json'),
    JSON.stringify(
      {
        'telemetry.telemetryLevel': 'off',
        'update.mode': 'none',
        'extensions.autoUpdate': false,
        'workbench.enableExperiments': false,
        'security.workspace.trust.enabled': false,
      },
      null,
      2,
    ),
  )
}

/** Launches one build, records renderer marks and a CPU profile until VS Code's startup profiler marker disappears. */
export const measureLaunch = async (
  options: Options,
  label: string,
  packagePath: string,
  runNumber: number,
  folder: string,
  userDataDir: string,
): Promise<RunResult> => {
  await mkdir(folder, { recursive: true })
  const marker = join(folder, 'startup-ready')
  await writeFile(marker, '')
  const port = await freePort()
  const args = [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--skip-welcome',
    '--skip-release-notes',
    '--new-window',
    '--disable-workspace-trust',
    '--password-store=basic',
    ...(options.cachedData ? [] : ['--no-cached-data']),
    `--user-data-dir=${userDataDir}`,
    `--extensions-dir=${join(folder, '..', '..', `${label}-extensions`)}`,
    `--prof-startup-prefix=${marker}`,
    `--remote-debugging-port=${port}`,
    '--remote-debugging-address=127.0.0.1',
    ...(options.folder ? [options.folder] : []),
  ]
  const spawnedAt = Date.now()
  const deadline = spawnedAt + 90000
  const child = spawn(join(packagePath, 'code-oss'), args, {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, NODE_OPTIONS: undefined, VSCODE_DEV: undefined },
  })
  let log = ''
  const append = (data: Buffer) => {
    log = (log + data.toString()).slice(-256 * 1024)
  }
  child.stdout.on('data', append)
  child.stderr.on('data', append)
  let session: Inspector | undefined
  const until = async <T>(probe: () => Promise<T | undefined>, interval = 10): Promise<T> => {
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error('VS Code exited early')
      const value = await probe()
      if (value !== undefined) return value
      await delay(interval)
    }
    throw new Error('Timed out after 90 seconds')
  }
  try {
    const url = await until(async () => {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1000) })
        const targets = (await response.json()) as { type: string; url: string; webSocketDebuggerUrl?: string }[]
        return targets.find((target) => target.type === 'page' && target.url.includes('workbench'))?.webSocketDebuggerUrl
      } catch {
        return undefined
      }
    })
    session = await Inspector.connect(url)
    await session.invoke('Profiler.enable')
    await session.invoke('Profiler.setSamplingInterval', { interval: options.samplingIntervalUs })
    await session.invoke('Profiler.start')
    await until(async () => ((await pathExists(marker)) ? undefined : true), 50)
    // Let the renderer settle so the clock sample below lines up with the end of the profile.
    await delay(200)
    const { result } = await session.invoke('Runtime.evaluate', {
      expression: `JSON.stringify({ now: performance.now(), timeOrigin: performance.timeOrigin, marks: performance.getEntriesByType('mark').filter(m => m.name.startsWith('code/')).map(m => [m.name, m.startTime]) })`,
      returnByValue: true,
    })
    const { profile } = (await session.invoke('Profiler.stop')) as { profile: CpuProfile }
    const page = JSON.parse(result.value) as { now: number; timeOrigin: number; marks: [string, number][] }
    const marks: Record<string, number> = {}
    for (const [name, startTime] of page.marks) if (!(name in marks)) marks[name] = startTime
    // Map renderer clock (performance.now) onto the profile clock (microseconds, same monotonic base).
    const profileEndMs = profile.endTime / 1000
    const offset = profileEndMs - page.now
    const toProfileMs = (markTime: number) => markTime + offset - profile.startTime / 1000
    const boundaries: Record<string, number> = { total: Number.POSITIVE_INFINITY }
    for (const name of ['code/didStartWorkbench', 'code/LifecyclePhase/Restored', 'code/LifecyclePhase/Eventually']) {
      if (name in marks) boundaries[name] = toProfileMs(marks[name])
    }
    const { selfTime, busy } = analyzeProfile(profile, boundaries)
    const metrics: Record<string, number> = {}
    for (const name of markNames) if (name in marks) metrics[name] = marks[name]
    if ('code/didStartWorkbench' in marks)
      metrics['wall: spawn → didStartWorkbench'] = page.timeOrigin + marks['code/didStartWorkbench'] - spawnedAt
    if ('code/LifecyclePhase/Eventually' in marks)
      metrics['wall: spawn → Eventually'] = page.timeOrigin + marks['code/LifecyclePhase/Eventually'] - spawnedAt
    for (const [name, value] of Object.entries(busy)) metrics[`cpu busy: ${name === 'total' ? 'profile' : name}`] = value
    metrics['cpu: (program)'] = selfTime['(program)'] || 0
    metrics['cpu: (garbage collector)'] = selfTime['(garbage collector)'] || 0
    if (options.keepProfiles) {
      await writeFile(join(folder, 'renderer.cpuprofile'), JSON.stringify(profile))
      // Mark times relative to the profile start, to analyze a phase of startup (e.g. until didStartWorkbench).
      const profileMarks = Object.fromEntries(Object.entries(marks).map(([name, time]) => [name, toProfileMs(time)]))
      await writeFile(join(folder, 'renderer-marks.json'), JSON.stringify(profileMarks, null, 2))
    }
    return { label, run: runNumber, marks, metrics, selfTime }
  } catch (error) {
    await writeFile(join(folder, 'launch.log'), log)
    return { label, run: runNumber, marks: {}, metrics: {}, selfTime: {}, error: String(error) }
  } finally {
    session?.dispose()
    if (child.pid) {
      // SIGTERM to the main process quits VS Code gracefully, which persists state (layout, font
      // measurements, caches) like a user closing the window does: the next launch is a warm start.
      try {
        process.kill(child.pid, 'SIGTERM')
      } catch {}
      const exitDeadline = Date.now() + 15000
      while (child.exitCode === null && child.signalCode === null && Date.now() < exitDeadline) await delay(50)
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {}
    }
  }
}

export const median = (values: readonly number[]): number => {
  if (values.length === 0) return Number.NaN
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const format = (value: number): string => (Number.isFinite(value) ? value.toFixed(1) : '-')

/** Renders a Markdown report: metric medians per build with deltas to the baseline, then the largest self-time changes. */
export const createReport = (
  options: Pick<Options, 'baseline' | 'topFunctions'>,
  labels: readonly string[],
  results: readonly RunResult[],
): string => {
  const ok = results.filter((result) => !result.error)
  const byLabel = new Map(labels.map((label) => [label, ok.filter((result) => result.label === label)]))
  const metricNames = [...new Set(ok.flatMap((result) => Object.keys(result.metrics)))]
  const lines: string[] = []
  lines.push(`| metric (median ms) | ${labels.map((label) => `${label} (n=${byLabel.get(label)!.length})`).join(' | ')} |`)
  lines.push(`|---|${labels.map(() => '---:').join('|')}|`)
  const baselineRuns = byLabel.get(options.baseline) || []
  for (const metric of metricNames) {
    const base = median(baselineRuns.map((result) => result.metrics[metric]).filter((value) => value !== undefined))
    const cells = labels.map((label) => {
      const value = median((byLabel.get(label) || []).map((result) => result.metrics[metric]).filter((v) => v !== undefined))
      if (label === options.baseline || !Number.isFinite(base)) return format(value)
      const delta = value - base
      return `${format(value)} (${delta >= 0 ? '+' : ''}${format(delta)})`
    })
    lines.push(`| ${metric} | ${cells.join(' | ')} |`)
  }
  const failures = results.filter((result) => result.error)
  if (failures.length) {
    lines.push('', `Failed launches: ${failures.map((result) => `${result.label}#${result.run} (${result.error})`).join(', ')}`)
  }
  const meanSelf = (label: string): Map<string, number> => {
    const runs = byLabel.get(label) || []
    const totals = new Map<string, number>()
    for (const result of runs) for (const [key, value] of Object.entries(result.selfTime)) totals.set(key, (totals.get(key) || 0) + value)
    for (const [key, value] of totals) totals.set(key, value / Math.max(1, runs.length))
    return totals
  }
  const baseSelf = meanSelf(options.baseline)
  lines.push('', `Top renderer self time in ${options.baseline} (mean ms per launch):`, '')
  for (const [key, value] of [...baseSelf].sort((a, b) => b[1] - a[1]).slice(0, options.topFunctions)) {
    lines.push(`- ${format(value)} ${key}`)
  }
  for (const label of labels) {
    if (label === options.baseline) continue
    const self = meanSelf(label)
    const keys = new Set([...baseSelf.keys(), ...self.keys()])
    const deltas = [...keys]
      .map((key) => [key, (self.get(key) || 0) - (baseSelf.get(key) || 0)] as const)
      .filter(([, delta]) => Math.abs(delta) >= 0.5)
      .sort((a, b) => a[1] - b[1])
    lines.push(
      '',
      `Largest self time changes ${options.baseline} → ${label} (mean ms per launch; minified names differ between builds):`,
      '',
    )
    for (const [key, delta] of [...deltas.slice(0, 15), ...deltas.slice(-15).reverse()])
      lines.push(`- ${delta >= 0 ? '+' : ''}${format(delta)} ${key}`)
  }
  return lines.join('\n') + '\n'
}

export const compareStartupPerformance = async (options: Options): Promise<string> => {
  if (process.platform !== 'linux') throw new Error('Startup comparison currently requires Linux (use xvfb-run in headless environments)')
  await mkdir(options.output, { recursive: true })
  const packages = new Map<string, string>()
  for (const build of options.builds) {
    packages.set(build.label, build.packagePath || (await prepareCommitBuild(options, build)))
  }
  const labels = options.builds.map((build) => build.label)
  // Short names: VS Code's IPC socket lives in the user data folder and its path must stay below 108 characters.
  const sessionFolder = join(options.output, `session-${Date.now().toString(36)}`)
  const userDataDirs = new Map(labels.map((label) => [label, join(sessionFolder, `${label}-ud`)]))
  for (const label of labels) {
    await writeSettings(userDataDirs.get(label)!)
    // The first launch of a profile does one-time work (first-run state, code caches); keep it out of the samples.
    console.log(`[startup-comparison] warm-up ${label}`)
    const warmup = await measureLaunch(
      options,
      label,
      packages.get(label)!,
      0,
      join(sessionFolder, `${label}-warmup`),
      userDataDirs.get(label)!,
    )
    if (warmup.error) throw new Error(`Warm-up launch of ${label} failed: ${warmup.error}`)
  }
  const results: RunResult[] = []
  for (let runNumber = 1; runNumber <= options.samples; runNumber++) {
    // Rotate the order so no build always runs first after a cool-down.
    const order = labels.map((_, index) => labels[(index + runNumber) % labels.length])
    for (const label of order) {
      const result = await measureLaunch(
        options,
        label,
        packages.get(label)!,
        runNumber,
        join(sessionFolder, `${label}-run-${runNumber}`),
        userDataDirs.get(label)!,
      )
      results.push(result)
      const summary = result.error
        ? result.error
        : `didStartWorkbench ${format(result.metrics['code/didStartWorkbench'])} ms, busy until Eventually ${format(result.metrics['cpu busy: code/LifecyclePhase/Eventually'])} ms`
      console.log(`[startup-comparison] ${label} #${runNumber}: ${summary}`)
    }
  }
  const report = createReport(options, labels, results)
  const meta = {
    generatedAt: new Date().toISOString(),
    environment: { platform: process.platform, os: release(), cpu: cpus()[0]?.model, cores: cpus().length, node: process.version },
    options,
    packages: Object.fromEntries(packages),
  }
  await writeFile(join(sessionFolder, 'results.json'), JSON.stringify({ meta, results }, null, 2))
  await writeFile(join(sessionFolder, 'report.md'), report)
  for (const entry of await readdir(sessionFolder)) {
    if (entry.endsWith('-ud')) await rm(join(sessionFolder, entry), { recursive: true, force: true })
  }
  console.log(report)
  console.log(`[startup-comparison] wrote ${join(sessionFolder, 'report.md')}`)
  return report
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await compareStartupPerformance(parseOptions(process.argv.slice(2)))
}
