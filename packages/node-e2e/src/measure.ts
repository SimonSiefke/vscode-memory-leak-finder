import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { DevtoolsProtocolRuntime } from '../../memory-leak-finder/src/parts/DevtoolsProtocol/DevtoolsProtocol.ts'
import * as PromiseReactionGrowth from '../../memory-leak-finder/src/parts/MeasurePromiseReactionGrowth/MeasurePromiseReactionGrowth.ts'
import { takeHeapSnapshot } from '../../memory-leak-finder/src/parts/HeapSnapshot/HeapSnapshot.ts'
import * as HttpAgentQueueGrowth from '../../memory-leak-finder/src/parts/MeasureHttpAgentQueueGrowth/MeasureHttpAgentQueueGrowth.ts'
import { launchHeapSnapshotWorker } from '../../memory-leak-finder/src/parts/LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'
import * as UncachedModuleGrowth from '../../memory-leak-finder/src/parts/MeasureUncachedModuleGrowth/MeasureUncachedModuleGrowth.ts'
import * as WebglResourcesGrowth from '../../memory-leak-finder/src/parts/MeasureWebglResourcesGrowth/MeasureWebglResourcesGrowth.ts'
import { getCount as countAbortListeners } from '../../memory-leak-finder/src/parts/MeasureAbortSignalListenerCount/MeasureAbortSignalListenerCount.ts'
import * as WebgpuResourcesGrowth from '../../memory-leak-finder/src/parts/MeasureWebgpuResourcesGrowth/MeasureWebgpuResourcesGrowth.ts'
import { create as createScriptHandler } from '../../memory-leak-finder/src/parts/ScriptHandler/ScriptHandler.ts'
import * as CanvasBackingStoreBytes from '../../memory-leak-finder/src/parts/MeasureCanvasBackingStoreBytes/MeasureCanvasBackingStoreBytes.ts'
import * as EsmModuleGrowth from '../../memory-leak-finder/src/parts/MeasureEsmModuleGrowth/MeasureEsmModuleGrowth.ts'
import * as ActiveIntervalCount from '../../memory-leak-finder/src/parts/MeasureActiveIntervalCount/MeasureActiveIntervalCount.ts'
import * as ActiveTimeoutCount from '../../memory-leak-finder/src/parts/MeasureActiveTimeoutCount/MeasureActiveTimeoutCount.ts'
import * as AnimationFrameGrowth from '../../memory-leak-finder/src/parts/MeasureAnimationFrameGrowth/MeasureAnimationFrameGrowth.ts'
import * as EmitterGrowth from '../../memory-leak-finder/src/parts/MeasureEventEmitterListenerGrowth/MeasureEventEmitterListenerGrowth.ts'
import * as FetchBodySurvivors from '../../memory-leak-finder/src/parts/MeasureFetchBodySurvivors/MeasureFetchBodySurvivors.ts'
import * as FinalizationRegistryHoldings from '../../memory-leak-finder/src/parts/MeasureFinalizationRegistryHoldings/MeasureFinalizationRegistryHoldings.ts'
import * as IndexeddbConnectionGrowth from '../../memory-leak-finder/src/parts/MeasureIndexeddbConnectionGrowth/MeasureIndexeddbConnectionGrowth.ts'
import { compareBunSnapshots } from './compareBunSnapshots.ts'
import { compareOpenFiles } from './compareOpenFiles.ts'
import { hasGrowthPerRun } from '../../memory-leak-finder/src/parts/HasGrowthPerRun/HasGrowthPerRun.ts'
import type { StoreSurvivors } from './asyncLocalStorageSurvivors.ts'
import { installPackages, type Packages } from './installPackages.ts'
import { launch, stopChild } from './launch.ts'
import { launchBrowser } from './launchBrowser.ts'
import { launchBun } from './launchBun.ts'
import type { Session } from '../../memory-leak-finder/src/parts/Session/Session.ts'
import type { GrowingFunction, MemoryGrowth, Runtime, ScenarioRef } from './types.ts'

export interface MeasureOptions {
  readonly runtime: Runtime
  /** The Node.js or Bun binary to measure. */
  readonly runtimePath: string
  readonly runtimeArgs: readonly string[]
  readonly runs: number
  readonly warmup: number
  readonly settle: number
  readonly resultsDir: string
  readonly keepSnapshots: boolean
  /** Ignore growth that is smaller than the number of runs. The function and memory measures always do. */
  readonly requireGrowthPerRun?: boolean
  readonly timeout: number
  /** Package versions or local paths that replace the ones of the scenarios. */
  readonly packageOverrides?: Packages
}

export interface MeasureResult {
  readonly scenarios: readonly string[]
  readonly runtimeVersion: string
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

type App = Awaited<ReturnType<typeof launch>> | (Awaited<ReturnType<typeof launchBun>> & { readonly rpc?: undefined })

const dispose = (app: App): void => {
  if ('dispose' in app) app.dispose()
  else app.rpc.dispose()
}

const withApp = async <T>(
  refs: readonly ScenarioRef[],
  options: MeasureOptions,
  runtimeArgs: readonly string[],
  use: (app: App, cwd: string) => Promise<T>,
): Promise<T> => {
  const { browser, packages } = refs[0]
  const packagesPath = packages && (await installPackages(packages, options.packageOverrides))
  // Scenarios write only below this folder. Unix socket paths need it to stay short.
  const cwd = await mkdtemp(join(tmpdir(), 'node-e2e-'))
  let app: App | undefined
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    app?.child.kill('SIGKILL')
    if (app) dispose(app)
  }, options.timeout)
  try {
    const launchRuntime = options.runtime === 'bun' ? launchBun : launch
    app = browser
      ? await launchBrowser(refs, cwd, packagesPath!)
      : await launchRuntime(options.runtimePath, refs, cwd, runtimeArgs, packagesPath)
    const exited = new Promise<never>((_, reject) => {
      app!.child.once('exit', (code, signal) =>
        reject(
          new Error(
            timedOut
              ? `Timed out after ${options.timeout} ms`
              : `${browser ? 'Chrome' : options.runtime === 'bun' ? 'Bun' : 'Node.js'} exited during the scenario (${signal ?? code})\n${app!.getLogs()}`,
          ),
        ),
      )
    })
    exited.catch(() => {})
    // A dying process closes the connection first. Prefer the exit reason and its output over that error.
    const driven = use(app, cwd).catch(async (error) => {
      await Promise.race([exited, delay(1000)])
      throw error
    })
    return await Promise.race([driven, exited])
  } finally {
    clearTimeout(timer)
    if (app) {
      dispose(app)
      await stopChild(app.child)
    }
    await rm(cwd, { recursive: true, force: true, maxRetries: 3 })
  }
}

const compareSnapshots = async (
  beforePath: string,
  afterPath: string,
  minCount: number,
  scriptMap: unknown,
): Promise<readonly GrowingFunction[]> => {
  if (!scriptMap) return compareBunSnapshots(beforePath, afterPath, minCount)
  await using worker = await launchHeapSnapshotWorker()
  return await worker.invoke('HeapSnapshot.compareFunctions2', beforePath, afterPath, { minCount, scriptMap })
}

// The first collection queues FinalizationRegistry callbacks. Run them, then collect what they released.
const collectGarbage = async ({ evaluate, rpc }: Pick<App, 'evaluate' | 'rpc'>) => {
  const collect = () => (rpc ? rpc.invoke('HeapProfiler.collectGarbage') : evaluate('nodeE2E.collectGarbage()'))
  await collect()
  await evaluate('nodeE2E.run(0, 100)')
  await collect()
}

const measureListeners =
  <Baseline, Result extends { readonly isLeak: boolean; readonly summary: string }>(
    start: (session: Session) => Promise<Baseline>,
    finish: (session: Session, before: Baseline) => Promise<Result>,
    prepare?: (session: Session) => Promise<void>,
  ) =>
  (refs: readonly ScenarioRef[], options: MeasureOptions) =>
    withApp(refs, options, options.runtimeArgs, async (app) => {
      const { evaluate, rpc } = app
      if (!rpc) throw new Error('Listener measures require the DevTools protocol')
      const { runs, settle, warmup } = options
      const { active, skipped, version } = await evaluate('nodeE2E.ready()')
      const base = { scenarios: refs.map((ref) => ref.name), runtimeVersion: version, runs, warmup, skipped }
      if (!active) return { ...base, isLeak: false as const, summary: '' }
      const run = async (cycles: number) => {
        await evaluate(`nodeE2E.run(${cycles}, ${settle})`)
        await collectGarbage(app)
      }
      await prepare?.(rpc)
      await run(warmup)
      const before = await start(rpc)
      await run(runs)
      const result = await finish(rpc, before)
      await evaluate('nodeE2E.teardown()')
      const { isLeak, summary, ...reports } = result
      const tooSmall = options.requireGrowthPerRun && Object.values(reports).every((report) => hasGrowthPerRun(report, runs) === false)
      return { ...base, ...result, isLeak: isLeak && !tooSmall }
    })

interface ListenerMeasure {
  readonly browserOnly?: boolean
  readonly nodeOnly: boolean
  measure(
    refs: readonly ScenarioRef[],
    options: MeasureOptions,
  ): Promise<{
    readonly isLeak: boolean
    readonly skipped: Readonly<Record<string, string>>
    readonly summary: string
  }>
}

export const listenerMeasures = new Map<string, ListenerMeasure>()

// Measures all given scenarios together, with one pair of heap snapshots.
export const measure = (refs: readonly ScenarioRef[], options: MeasureOptions): Promise<MeasureResult> =>
  withApp(refs, options, options.runtimeArgs, async ({ evaluate, rpc }, cwd) => {
    const { resultsDir, runs, settle, warmup } = options
    const scriptHandler = createScriptHandler()
    if (rpc) await scriptHandler.start(rpc)
    const { active, skipped, version } = await evaluate('nodeE2E.ready()')
    const base = { scenarios: refs.map((ref) => ref.name), runtimeVersion: version, runs, warmup, skipped }
    if (!active) return { ...base, isLeak: false, namedFunctionCount3: [] }
    const beforePath = join(cwd, 'before.heapsnapshot')
    const afterPath = join(cwd, 'after.heapsnapshot')
    const snapshot = async (path: string) => {
      await collectGarbage({ evaluate, rpc })
      if (rpc) await takeHeapSnapshot(rpc, path, { reportProgress: false })
      else await evaluate(`nodeE2E.writeSnapshot(${JSON.stringify(path)})`)
      return refs[0].browser ? {} : evaluate('nodeE2E.countOpenFiles()')
    }
    await evaluate(`nodeE2E.run(${warmup}, ${settle})`)
    const openBefore = await snapshot(beforePath)
    await evaluate(`nodeE2E.run(${runs}, ${settle})`)
    const openAfter = await snapshot(afterPath)
    await evaluate('nodeE2E.teardown()')
    const growing = await compareSnapshots(beforePath, afterPath, runs, rpc && scriptHandler.scriptMap)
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
  })

export const measurePromiseReactionGrowth = measureListeners(PromiseReactionGrowth.start, async (session, before) => {
  const report = PromiseReactionGrowth.compare(before, await PromiseReactionGrowth.stop(session))
  return { isLeak: PromiseReactionGrowth.isLeak(report), promiseReactionGrowth: report, summary: PromiseReactionGrowth.summary(report) }
})
listenerMeasures.set('promise-reaction-growth', { nodeOnly: false, measure: measurePromiseReactionGrowth })

export const measureUncachedModuleGrowth = measureListeners(UncachedModuleGrowth.start, async (session, before) => {
  const report = UncachedModuleGrowth.compare(before, await UncachedModuleGrowth.stop(session))
  return { isLeak: UncachedModuleGrowth.isLeak(report), uncachedModuleGrowth: report, summary: UncachedModuleGrowth.summary(report) }
})

listenerMeasures.set('uncached-module-growth', { nodeOnly: true, measure: measureUncachedModuleGrowth })

export const measureHttpAgentQueueGrowth = measureListeners(HttpAgentQueueGrowth.start, async (session, before) => {
  const report = HttpAgentQueueGrowth.compare(before, await HttpAgentQueueGrowth.stop(session))
  return { isLeak: HttpAgentQueueGrowth.isLeak(report), httpAgentQueueGrowth: report, summary: HttpAgentQueueGrowth.summary(report) }
})
listenerMeasures.set('http-agent-queue-growth', { nodeOnly: true, measure: measureHttpAgentQueueGrowth })

export const measureAbortListeners = measureListeners(countAbortListeners, async (session, before) => {
  const after = await countAbortListeners(session)
  const delta = after - before
  const summary = `Abort listeners: ${before} → ${after} (delta ${delta})`
  return { isLeak: delta > 0, abortSignalListenerCount: { before, after, delta }, summary }
})

listenerMeasures.set('abort-signal-listener-count', { nodeOnly: false, measure: measureAbortListeners })

const measureActiveTimers = (label: string, timers: typeof ActiveIntervalCount | typeof ActiveTimeoutCount) =>
  measureListeners(
    (session) => timers.start(session, ''),
    async (session, before) => {
      const after = await timers.stop(session, '')
      const delta = after - before
      return { isLeak: delta > 0, [timers.id]: { before, after, delta }, summary: `${label}: ${before} → ${after} (delta ${delta})` }
    },
    timers.prepare,
  )

export const measureActiveIntervals = measureActiveTimers('Active intervals', ActiveIntervalCount)
listenerMeasures.set('active-interval-count', { nodeOnly: false, measure: measureActiveIntervals })

export const measureActiveTimeouts = measureActiveTimers('Active timeouts', ActiveTimeoutCount)
listenerMeasures.set('active-timeout-count', { nodeOnly: false, measure: measureActiveTimeouts })

export const measureWebglResourcesGrowth = measureListeners(
  WebglResourcesGrowth.start,
  async (session, before) => {
    const report = WebglResourcesGrowth.compare(before, await WebglResourcesGrowth.stop(session))
    return { isLeak: WebglResourcesGrowth.isLeak(report), webglResourcesGrowth: report, summary: WebglResourcesGrowth.summary(report) }
  },
  WebglResourcesGrowth.prepare,
)
listenerMeasures.set('webgl-resources-growth', { nodeOnly: false, browserOnly: true, measure: measureWebglResourcesGrowth })

export const measureFinalizationRegistryHoldings = measureListeners(FinalizationRegistryHoldings.start, async (session, before) => {
  const report = FinalizationRegistryHoldings.compare(before, await FinalizationRegistryHoldings.stop(session))
  return {
    isLeak: FinalizationRegistryHoldings.isLeak(report),
    finalizationRegistryHoldings: report,
    summary: FinalizationRegistryHoldings.summary(report),
  }
})

listenerMeasures.set('finalization-registry-holdings', { nodeOnly: false, measure: measureFinalizationRegistryHoldings })

export const measureWebgpuResourcesGrowth = measureListeners(
  WebgpuResourcesGrowth.start,
  async (session, before) => {
    const report = WebgpuResourcesGrowth.compare(before, await WebgpuResourcesGrowth.stop(session))
    return { isLeak: WebgpuResourcesGrowth.isLeak(report), webgpuResourcesGrowth: report, summary: WebgpuResourcesGrowth.summary(report) }
  },
  WebgpuResourcesGrowth.prepare,
)
listenerMeasures.set('webgpu-resources-growth', { nodeOnly: false, browserOnly: true, measure: measureWebgpuResourcesGrowth })

// Only runs the cycles. Fails when the process doesn't survive them, for example because of a segmentation fault.
export const measureCrash = (
  refs: readonly ScenarioRef[],
  options: MeasureOptions,
): Promise<{ readonly runtimeVersion: string; readonly skipped: Readonly<Record<string, string>> }> =>
  withApp(
    refs,
    options,
    options.runtime === 'bun' ? options.runtimeArgs : ['--expose-gc', ...options.runtimeArgs],
    async ({ evaluate }) => {
      const { skipped, version } = await evaluate('nodeE2E.ready()')
      await evaluate(`nodeE2E.run(${options.runs}, ${options.settle})`)
      await evaluate('nodeE2E.teardown()')
      return { runtimeVersion: version, skipped }
    },
  )

export const measureCanvasBackingStoreBytes = measureListeners(CanvasBackingStoreBytes.start, async (session, before) => {
  const report = CanvasBackingStoreBytes.compare(before, await CanvasBackingStoreBytes.stop(session))
  return {
    isLeak: CanvasBackingStoreBytes.isLeak(report),
    canvasBackingStoreBytes: report,
    summary: CanvasBackingStoreBytes.summary(report),
  }
})
listenerMeasures.set('canvas-backing-store-bytes', { nodeOnly: false, browserOnly: true, measure: measureCanvasBackingStoreBytes })

export const measureAsyncLocalStorageSurvivors = measureListeners(
  (session) => DevtoolsProtocolRuntime.evaluate(session, { expression: 'nodeE2E.trackStores()', returnByValue: true }),
  async (session) => {
    const asyncLocalStorageSurvivors: StoreSurvivors[] = await DevtoolsProtocolRuntime.evaluate(session, {
      expression: 'nodeE2E.storeSurvivors()',
      returnByValue: true,
    })
    const retained = asyncLocalStorageSurvivors.reduce((sum, row) => sum + row.survivors, 0)
    return {
      isLeak: retained > 0,
      asyncLocalStorageSurvivors,
      summary: `AsyncLocalStorage stores surviving garbage collection: ${retained}`,
    }
  },
)

listenerMeasures.set('async-local-storage-survivors', { nodeOnly: true, measure: measureAsyncLocalStorageSurvivors })

export const measureAnimationFrameGrowth = measureListeners(
  AnimationFrameGrowth.start,
  async (session, before) => {
    const report = AnimationFrameGrowth.compare(before, await AnimationFrameGrowth.stop(session))
    return { isLeak: AnimationFrameGrowth.isLeak(report), animationFrameGrowth: report, summary: AnimationFrameGrowth.summary(report) }
  },
  AnimationFrameGrowth.prepare,
)
listenerMeasures.set('animation-frame-growth', { nodeOnly: false, browserOnly: true, measure: measureAnimationFrameGrowth })

// Measures the scenarios one after another in one process. Finds what heap snapshots don't show: native memory, strings, plain
// objects, and objects in V8 caches that are cleared by taking a snapshot.
export const measureMemory = (
  refs: readonly ScenarioRef[],
  options: MeasureOptions,
  windowMs: number,
): Promise<{
  readonly runtimeVersion: string
  readonly skipped: Readonly<Record<string, string>>
  readonly growth: readonly MemoryGrowth[]
}> =>
  withApp(
    refs,
    options,
    options.runtime === 'bun' ? options.runtimeArgs : ['--expose-gc', ...options.runtimeArgs],
    async ({ evaluate }) => {
      const { skipped, version } = await evaluate('nodeE2E.ready()')
      const growth = await evaluate(`nodeE2E.memory(${windowMs})`)
      await evaluate('nodeE2E.teardown()')
      return { runtimeVersion: version, skipped, growth }
    },
  )

export const measureFetchBodySurvivors = measureListeners(FetchBodySurvivors.start, async (session, before) => {
  const report = FetchBodySurvivors.compare(before, await FetchBodySurvivors.stop(session))
  return { isLeak: FetchBodySurvivors.isLeak(report), fetchBodySurvivors: report, summary: FetchBodySurvivors.summary(report) }
})
listenerMeasures.set('fetch-body-survivors', { nodeOnly: false, measure: measureFetchBodySurvivors })

export const measureEsmModuleGrowth = measureListeners(EsmModuleGrowth.start, async (session, before) => {
  const report = EsmModuleGrowth.compare(before, await EsmModuleGrowth.stop(session))
  return { isLeak: EsmModuleGrowth.isLeak(report), esmModuleGrowth: report, summary: EsmModuleGrowth.summary(report) }
})

listenerMeasures.set('esm-module-growth', { nodeOnly: true, measure: measureEsmModuleGrowth })

export const measureEmitterListeners = measureListeners(EmitterGrowth.start, async (session) => {
  const rows = await EmitterGrowth.stop(session)
  return { isLeak: EmitterGrowth.isLeak(rows), eventEmitterListenerGrowth: rows, summary: EmitterGrowth.summary(rows) }
})

listenerMeasures.set('event-emitter-listener-growth', { nodeOnly: true, measure: measureEmitterListeners })

export const measureIndexeddbConnectionGrowth = measureListeners(
  IndexeddbConnectionGrowth.start,
  async (session, before) => {
    const report = IndexeddbConnectionGrowth.compare(before, await IndexeddbConnectionGrowth.stop(session))
    return {
      isLeak: IndexeddbConnectionGrowth.isLeak(report),
      indexeddbConnectionGrowth: report,
      summary: IndexeddbConnectionGrowth.summary(report),
    }
  },
  IndexeddbConnectionGrowth.prepare,
)
listenerMeasures.set('indexeddb-connection-growth', { nodeOnly: false, browserOnly: true, measure: measureIndexeddbConnectionGrowth })
