import type { Rpc } from '@lvce-editor/rpc'
import { rm } from 'node:fs/promises'
import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import type { Workers } from '../Workers/Workers.ts'
import * as JsonFile from '../JsonFile/JsonFile.ts'
import * as MemoryLeakFinder from '../MemoryLeakFinder/MemoryLeakFinder.ts'
import { type RunContext, getCompareContext, runTest } from '../RunContext/RunContext.ts'
import { runMemoryCityComparisons } from '../RunMemoryCityComparisons/RunMemoryCityComparisons.ts'
import * as Timeout from '../Timeout/Timeout.ts'

/** Captures the renderer and the extension host around the same test run and combines both results. */
export const measureMemoryCity = async (
  context: RunContext,
  workers: Workers,
  test: FormattedPath,
  rendererRpc: Rpc,
  resultPath: string,
): Promise<void> => {
  const { connectionId, options } = context
  const { runs, timeoutBetween } = options
  const extensionHostRpc = workers.memoryRpc
  const rendererResultPath = `${resultPath}.renderer.tmp`
  const extensionHostResultPath = `${resultPath}.extension-host.tmp`
  try {
    await Promise.all([MemoryLeakFinder.start(rendererRpc, connectionId), MemoryLeakFinder.start(extensionHostRpc, connectionId)])
    const testRunsResult = await runTest(context, workers, test, runs, () =>
      Promise.all([
        MemoryLeakFinder.runCompletion(rendererRpc, connectionId),
        MemoryLeakFinder.runCompletion(extensionHostRpc, connectionId),
      ]),
    )
    if (timeoutBetween) {
      await Timeout.setTimeout(timeoutBetween)
    }
    await Promise.all([MemoryLeakFinder.stop(rendererRpc, connectionId), MemoryLeakFinder.stop(extensionHostRpc, connectionId)])
    const compareContext = getCompareContext(runs, testRunsResult)
    // Analyze sequentially so two full dominator graphs never compete for
    // memory. Capture remains simultaneous around the shared scenario.
    await runMemoryCityComparisons(
      () => MemoryLeakFinder.compare(rendererRpc, connectionId, compareContext, rendererResultPath),
      () => MemoryLeakFinder.compare(extensionHostRpc, connectionId, compareContext, extensionHostResultPath),
    )
    const [rendererResult, extensionHostResult] = await Promise.all([
      JsonFile.readJson(rendererResultPath),
      JsonFile.readJson(extensionHostResultPath),
    ])
    await JsonFile.writeJson(resultPath, {
      isLeak: false,
      memoryCity: {
        owners: {
          extensionHost: extensionHostResult.memoryCity || extensionHostResult,
          renderer: rendererResult.memoryCity || rendererResult,
        },
      },
    })
  } finally {
    await Promise.all([rendererRpc.dispose(), rm(rendererResultPath, { force: true }), rm(extensionHostResultPath, { force: true })])
  }
}
