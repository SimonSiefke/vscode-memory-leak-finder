import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { summary as emitterSummary } from '../../memory-leak-finder/src/parts/MeasureEventEmitterListenerGrowth/MeasureEventEmitterListenerGrowth.ts'
import { isMemoryLeak } from './isMemoryLeak.ts'
import { listScenarios } from './listScenarios.ts'
import { getFileName, measure, measureAbortListeners, measureCrash, measureEmitterListeners, measureMemory } from './measure.ts'
import { groupScenarios, selectScenarios } from './selectScenarios.ts'
import type { Runtime, ScenarioRef } from './types.ts'

const root = resolve(import.meta.dirname, '../../..')

const positiveInteger = (value: string, name: string): number => {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < 1) throw new Error(`${name} must be a positive integer`)
  return number
}

const parsePackage = (value: string): [string, string] => {
  const index = value.indexOf('=')
  if (index < 1) throw new Error(`--package must be <name>=<spec>, got ${value}`)
  return [value.slice(0, index), value.slice(index + 1)]
}

const runtimes: readonly Runtime[] = ['node', 'bun']

const main = async (): Promise<void> => {
  const { values } = parseArgs({
    options: {
      only: { type: 'string' },
      measure: { type: 'string', default: 'named-function-count3' },
      runs: { type: 'string', default: '17' },
      warmup: { type: 'string', default: '5' },
      settle: { type: 'string', default: '200' },
      timeout: { type: 'string', default: '60000' },
      concurrency: { type: 'string', default: '3' },
      group: { type: 'string', default: '20' },
      shard: { type: 'string', default: '1/1' },
      runtime: { type: 'string', default: 'node' },
      node: { type: 'string', default: process.execPath },
      'node-arg': { type: 'string', multiple: true, default: [] },
      bun: { type: 'string', default: 'bun' },
      'bun-arg': { type: 'string', multiple: true, default: [] },
      package: { type: 'string', multiple: true, default: [] },
      'results-dir': { type: 'string' },
      'keep-snapshots': { type: 'boolean', default: false },
      'check-leaks': { type: 'boolean', default: false },
      list: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help) {
    console.log(`Usage: npm run e2e:node -- [options]
  --only <patterns>      Comma-separated scenario names or regular expressions (default: all except controls
                         and npm packages)
  --measure <name>       named-function-count3, abort-signal-listener-count, event-emitter-listener-growth,
                         memory or crash (default: named-function-count3)
  --runtime <name>       node or bun. Only runs scenarios that support it (default: node)
  --node <path>          Node.js binary to measure (default: the current one)
  --node-arg <arg>       Extra argument for the measured process, can be repeated
  --bun <path>           Bun binary to measure (default: bun)
  --bun-arg <arg>        Like --node-arg, for Bun
  --package <name>=<spec>
                         Replace a package version, for example with a local tarball. Can be repeated
  --runs <n>             Measured cycles (default: 17)
  --warmup <n>           Warmup cycles before the first snapshot (default: 5)
  --settle <ms>          Wait after the cycles, before each snapshot (default: 200)
  --timeout <ms>         Time limit per measurement (default: 60000)
  --concurrency <n>      Scenarios measured at the same time, each in its own process (default: 3)
  --group <n>            Screen up to n scenarios of a file together. Groups that grow or fail are
                         split until each such scenario is measured on its own (default: 20)
  --shard <i>/<n>        Measure one of n parts of the selected scenarios
  --results-dir <path>   Override the results directory
  --keep-snapshots       Keep the heap snapshots next to the results
  --check-leaks          Exit with code 1 when the selected measure detects growth
  --list                 Print the scenario names`)
    return
  }
  if (
    !['named-function-count3', 'abort-signal-listener-count', 'event-emitter-listener-growth', 'memory', 'crash'].includes(values.measure)
  )
    throw new Error(`Unknown measure ${values.measure}`)
  const runtime = runtimes.find((name) => name === values.runtime)
  if (!runtime) throw new Error(`Unknown runtime ${values.runtime}`)
  const isAbortListeners = values.measure === 'abort-signal-listener-count'
  const isEmitterListeners = values.measure === 'event-emitter-listener-growth'
  if ((isAbortListeners || isEmitterListeners) && runtime === 'bun') throw new Error(`--measure ${values.measure} doesn't support Bun`)
  const measureCycles = isAbortListeners ? measureAbortListeners : isEmitterListeners ? measureEmitterListeners : measure
  const isMemory = values.measure === 'memory'
  const isCrash = values.measure === 'crash'
  const available = (await listScenarios()).filter((ref) => ref.runtimes.includes(runtime))
  if (values.list) return console.log(available.map((ref) => ref.name).join('\n'))
  const names = selectScenarios(
    available.map((ref) => ref.name),
    values.only,
  )
  const selectedNames = new Set(names)
  const selected = available.filter((ref) => selectedNames.has(ref.name))
  if (isMemory && selected.some((ref) => ref.browser)) throw new Error("--measure memory doesn't support browser scenarios")
  if (isEmitterListeners && selected.some((ref) => ref.browser))
    throw new Error("--measure event-emitter-listener-growth doesn't support browser scenarios")
  const resultsDir = values['results-dir']
    ? resolve(values['results-dir'])
    : join(root, '.vscode-memory-leak-finder-results', runtime, values.measure)
  await mkdir(resultsDir, { recursive: true })
  const options = {
    runtime,
    runtimePath: runtime === 'bun' ? values.bun : values.node,
    runtimeArgs: values[`${runtime}-arg`],
    runs: positiveInteger(values.runs, '--runs'),
    warmup: positiveInteger(values.warmup, '--warmup'),
    settle: positiveInteger(values.settle, '--settle'),
    timeout: positiveInteger(values.timeout, '--timeout'),
    keepSnapshots: values['keep-snapshots'],
    packageOverrides: Object.fromEntries(values.package.map(parsePackage)),
    resultsDir,
  }
  const [shardIndex, shardCount] = values.shard.split('/').map((value) => positiveInteger(value, '--shard'))
  const queue = groupScenarios(selected, positiveInteger(values.group, '--group')).filter(
    (_, index) => index % shardCount === shardIndex - 1,
  )
  const counts = { clean: 0, growing: 0, skipped: 0, failed: 0 }

  const report = async (ref: ScenarioRef) => {
    if (isMemory) return reportMemory(ref)
    if (isCrash) return reportCrash(ref)
    try {
      let result = await measureCycles([ref], options)
      // Lazily cleaned up timers and caches also grow for a moment. Only report what survives a longer wait.
      if (result.isLeak) result = await measureCycles([ref], { ...options, settle: Math.max(options.settle, 2500) })
      if (result.skipped[ref.name]) {
        counts.skipped++
        console.log(`SKIP  ${ref.name}: ${result.skipped[ref.name]}`)
      } else if (result.isLeak) {
        counts.growing++
        await writeFile(join(resultsDir, `${getFileName(ref.name)}.json`), JSON.stringify(result, null, 2) + '\n')
        if ('eventEmitterListenerGrowth' in result) {
          return console.log(
            `GROWS ${ref.name} (listener growth in ${options.runs} runs)\n${emitterSummary(result.eventEmitterListenerGrowth)}`,
          )
        }
        if ('abortSignalListenerCount' in result) {
          const { before, after, delta } = result.abortSignalListenerCount
          return console.log(`GROWS ${ref.name} (abort listeners: ${before} → ${after}, +${delta} in ${options.runs} runs)`)
        }
        const rows = result.namedFunctionCount3
          .toSorted((a, b) => b.delta - a.delta)
          .slice(0, 8)
          .map((row) => `        +${row.delta} ${row.name} ${row.originalLocation ?? row.sourceLocation ?? ''}`)
        console.log([`GROWS ${ref.name} (${result.namedFunctionCount3.length} locations, ${options.runs} runs)`, ...rows].join('\n'))
      } else {
        counts.clean++
        await writeFile(join(resultsDir, `${getFileName(ref.name)}.json`), JSON.stringify(result, null, 2) + '\n')
        console.log(`OK    ${ref.name}`)
      }
    } catch (error) {
      counts.failed++
      console.log(`FAIL  ${ref.name}: ${error instanceof Error ? error.message : error}`)
    }
  }

  const reportCrash = async (ref: ScenarioRef) => {
    try {
      const { skipped } = await measureCrash([ref], options)
      if (skipped[ref.name]) {
        counts.skipped++
        return console.log(`SKIP  ${ref.name}: ${skipped[ref.name]}`)
      }
      counts.clean++
      console.log(`OK    ${ref.name}`)
    } catch (error) {
      counts.failed++
      const message = error instanceof Error ? error.message : `${error}`
      await writeFile(join(resultsDir, `${getFileName(ref.name)}.json`), JSON.stringify({ name: ref.name, error: message }, null, 2) + '\n')
      console.log(`FAIL  ${ref.name}: ${message}`)
    }
  }

  const reportMemory = async (ref: ScenarioRef) => {
    try {
      // Longer than the screening, because short windows are noisy.
      const { growth, runtimeVersion, skipped } = await measureMemory([ref], options, 500)
      if (skipped[ref.name]) {
        counts.skipped++
        return console.log(`SKIP  ${ref.name}: ${skipped[ref.name]}`)
      }
      const isLeak = isMemoryLeak(growth[0])
      await writeFile(
        join(resultsDir, `${getFileName(ref.name)}.json`),
        JSON.stringify({ ...growth[0], runtimeVersion, isLeak }, null, 2) + '\n',
      )
      if (!isLeak) {
        counts.clean++
        return console.log(`OK    ${ref.name}`)
      }
      counts.growing++
      const { cycles, external, heap, rss } = growth[0]
      console.log(`GROWS ${ref.name} (bytes per cycle: heap ${heap}, external ${external}, rss ${rss}; ${cycles} cycles per window)`)
    } catch (error) {
      counts.failed++
      console.log(`FAIL  ${ref.name}: ${error instanceof Error ? error.message : error}`)
    }
  }

  // Memory is measured per scenario, so only the growing ones have to be measured again on their own.
  const screenMemory = async (group: readonly ScenarioRef[]): Promise<readonly ScenarioRef[]> => {
    const { growth, skipped } = await measureMemory(group, options, 100)
    const growing = new Set(growth.filter(isMemoryLeak).map(({ name }) => name))
    for (const [name, reason] of Object.entries(skipped)) console.log(`SKIP  ${name}: ${reason}`)
    counts.skipped += Object.keys(skipped).length
    counts.clean += growth.length - growing.size
    if (growth.length > growing.size) console.log(`OK    ${growth.length - growing.size} of ${group.length} from ${group[0].name}`)
    return group.filter(({ name }) => growing.has(name))
  }

  const screen = async (group: readonly ScenarioRef[]): Promise<boolean> => {
    try {
      if (isMemory) {
        pending.unshift(...(await screenMemory(group)).map((ref) => [ref]))
        return true
      }
      const result = isCrash ? { ...(await measureCrash(group, options)), isLeak: false } : await measureCycles(group, options)
      if (result.isLeak) return false
      const skipped = Object.entries(result.skipped)
      counts.skipped += skipped.length
      counts.clean += group.length - skipped.length
      console.log(`OK    ${group[0].name}${group.length > 1 ? ` and ${group.length - 1} more` : ''}`)
      for (const [name, reason] of skipped) console.log(`SKIP  ${name}: ${reason}`)
      return true
    } catch {
      return false
    }
  }

  // Groups that grow or fail are split in half until the responsible scenarios are on their own.
  const pending = [...queue]
  let active = 0
  const work = async () => {
    while (pending.length || active) {
      const group = pending.shift()
      if (!group) {
        await delay(50)
        continue
      }
      active++
      if (group.length === 1) {
        await report(group[0])
      } else if (!(await screen(group))) {
        const middle = Math.ceil(group.length / 2)
        pending.unshift(group.slice(0, middle), group.slice(middle))
      }
      active--
    }
  }
  await Promise.all(Array.from({ length: positiveInteger(values.concurrency, '--concurrency') }, work))
  console.log(`\n${counts.clean} clean, ${counts.growing} growing, ${counts.skipped} skipped, ${counts.failed} failed`)
  console.log(`Results: ${resultsDir}`)
  if (counts.failed || (values['check-leaks'] && counts.growing)) process.exitCode = 1
}

await main()
