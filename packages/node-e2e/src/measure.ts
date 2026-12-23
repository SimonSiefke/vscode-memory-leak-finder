import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { takeHeapSnapshot } from '../../memory-leak-finder/src/parts/HeapSnapshot/HeapSnapshot.ts'
import { launchHeapSnapshotWorker } from '../../memory-leak-finder/src/parts/LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'
import { create as createScriptHandler } from '../../memory-leak-finder/src/parts/ScriptHandler/ScriptHandler.ts'
import { compareOpenFiles } from './compareOpenFiles.ts'
import { installPackages, type Packages } from './installPackages.ts'
import { launch, stopChild } from './launch.ts'
import { launchBrowser } from './launchBrowser.ts'
import type { GrowingFunction, ScenarioRef } from './types.ts'

export interface MeasureOptions {
  readonly nodePath: string
  readonly nodeArgs: readonly string[]
  readonly runs: number
  readonly warmup: number
  readonly settle: number
  readonly resultsDir: string
  readonly keepSnapshots: boolean
  readonly timeout: number
  /** Package versions or local paths that replace the ones of the scenarios. */
  readonly packageOverrides?: Packages
}

export interface MeasureResult {
  readonly scenarios: readonly string[]
  readonly nodeVersion: string
  readonly runs: number
  readonly warmup: number
  readonly skipped: Readonly<Record<string, string>>
  readonly isLeak: boolean
  readonly namedFunctionCount3: readonly GrowingFunction[]
}

export const getFileName = (name: string): string => name.replaceAll('/', '-')

// Locations start at node_modules or at the scenarios folder, independent of where this repository is.
const shortenLocation = (location: string): string => location.replace(/^.*\/(?:\.vscode-npm-e2e-packages\/[^/]+|packages\/node-e2e)\//, '')

const shortenLocations = (row: GrowingFunction): GrowingFunction => ({
  ...row,
  ...(row.sourceLocation && { sourceLocation: shortenLocation(row.sourceLocation) }),
  ...(row.originalLocation && { originalLocation: shortenLocation(row.originalLocation) }),
})

// Measures all given scenarios together, with one pair of heap snapshots.
export const measure = async (refs: readonly ScenarioRef[], options: MeasureOptions): Promise<MeasureResult> => {
  const { nodeArgs, nodePath, resultsDir, runs, settle, warmup } = options
  const { browser, packages } = refs[0]
  const packagesPath = packages && (await installPackages(packages, options.packageOverrides))
  // Scenarios write only below this folder. Unix socket paths need it to stay short.
  const cwd = await mkdtemp(join(tmpdir(), 'node-e2e-'))
  let app: Awaited<ReturnType<typeof launch>> | undefined
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    app?.child.kill('SIGKILL')
    app?.rpc.dispose()
  }, options.timeout)
  try {
    app = browser ? await launchBrowser(refs, cwd, packagesPath!) : await launch(nodePath, refs, cwd, nodeArgs, packagesPath)
    const { evaluate, rpc } = app
    const exited = new Promise<never>((_, reject) => {
      app!.child.once('exit', (code, signal) =>
        reject(
          new Error(
            timedOut
              ? `Timed out after ${options.timeout} ms`
              : `${browser ? 'Chrome' : 'Node.js'} exited during the scenario (${signal ?? code})\n${app!.getLogs()}`,
          ),
        ),
      )
    })
    exited.catch(() => {})
    const drive = async (): Promise<MeasureResult> => {
      const scriptHandler = createScriptHandler()
      await scriptHandler.start(rpc)
      const { active, skipped, version } = await evaluate('nodeE2E.ready()')
      const base = { scenarios: refs.map((ref) => ref.name), nodeVersion: version, runs, warmup, skipped }
      if (!active) return { ...base, isLeak: false, namedFunctionCount3: [] }
      const beforePath = join(cwd, 'before.heapsnapshot')
      const afterPath = join(cwd, 'after.heapsnapshot')
      const snapshot = async (path: string) => {
        // The first collection queues FinalizationRegistry callbacks. Run them, then collect what they released.
        await rpc.invoke('HeapProfiler.collectGarbage')
        await evaluate('nodeE2E.run(0, 100)')
        await rpc.invoke('HeapProfiler.collectGarbage')
        await takeHeapSnapshot(rpc, path, { reportProgress: false })
        return browser ? {} : evaluate('nodeE2E.countOpenFiles()')
      }
      await evaluate(`nodeE2E.run(${warmup}, ${settle})`)
      const openBefore = await snapshot(beforePath)
      await evaluate(`nodeE2E.run(${runs}, ${settle})`)
      const openAfter = await snapshot(afterPath)
      await evaluate('nodeE2E.teardown()')
      await using worker = await launchHeapSnapshotWorker()
      const growing: readonly GrowingFunction[] = await worker.invoke('HeapSnapshot.compareFunctions2', beforePath, afterPath, {
        minCount: runs,
        scriptMap: scriptHandler.scriptMap,
      })
      const namedFunctionCount3 = [...compareOpenFiles(openBefore, openAfter, runs), ...growing.map(shortenLocations)]
      if (options.keepSnapshots) {
        const target = join(resultsDir, '..', 'snapshots', getFileName(refs[0].name))
        await mkdir(target, { recursive: true })
        await Promise.all([
          copyFile(beforePath, join(target, 'before.heapsnapshot')),
          copyFile(afterPath, join(target, 'after.heapsnapshot')),
        ])
      }
      return { ...base, isLeak: namedFunctionCount3.length > 0, namedFunctionCount3 }
    }
    // A dying process closes the inspector first. Prefer the exit reason and its output over that error.
    const driven = drive().catch(async (error) => {
      await Promise.race([exited, delay(1000)])
      throw error
    })
    return await Promise.race([driven, exited])
  } finally {
    clearTimeout(timer)
    app?.rpc.dispose()
    if (app) await stopChild(app.child)
    await rm(cwd, { recursive: true, force: true, maxRetries: 3 })
  }
}
