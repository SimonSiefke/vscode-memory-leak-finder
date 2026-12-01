import { readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Attributes CPU profile samples to VS Code IPC encode/decode work.
 *
 * The goal is an upper bound: how much time would disappear if the JS-side
 * IPC codec cost were zero? Each sample is attributed at most once, to the
 * outermost matching frame on its stack, so recursive `serialize` calls and
 * nested codec helpers are not double counted.
 *
 * Works on unminified VS Code dev builds (`out/`), where function names and
 * script urls are intact.
 */

export type BucketId = 'channel.serialize' | 'channel.deserialize' | 'rpc.serialize' | 'rpc.deserialize' | 'transport.send'

export const codecBuckets: readonly BucketId[] = ['channel.serialize', 'channel.deserialize', 'rpc.serialize', 'rpc.deserialize']

export const allBuckets: readonly BucketId[] = [...codecBuckets, 'transport.send']

export interface CallFrame {
  readonly functionName: string
  readonly url: string
}

interface ProfileNode {
  readonly id: number
  readonly callFrame: CallFrame
  readonly children?: readonly number[]
}

export interface CpuProfile {
  readonly nodes: readonly ProfileNode[]
  readonly samples: readonly number[]
  readonly timeDeltas: readonly number[]
  readonly startTime: number
  readonly endTime: number
}

export interface BucketCost {
  readonly samples: number
  readonly ms: number
}

export interface ProfileCost {
  readonly name: string
  readonly totalMs: number
  readonly idleMs: number
  readonly busyMs: number
  readonly sampleCount: number
  readonly buckets: Readonly<Record<BucketId, BucketCost>>
  readonly codecMs: number
  /** Top self-time functions inside codec buckets, useful for sanity checking the rules. */
  readonly topCodecFrames: readonly { readonly frame: string; readonly ms: number }[]
}

const endsWithAny = (url: string, suffixes: readonly string[]): boolean => {
  return suffixes.some((suffix) => url.endsWith(suffix))
}

const channelCodecFiles = ['/vs/base/parts/ipc/common/ipc.js']
const rpcCodecFiles = ['/vs/workbench/services/extensions/common/rpcProtocol.js']
const transportFiles = [
  '/vs/base/parts/ipc/common/ipc.electron.js',
  '/vs/base/parts/ipc/common/ipc.mp.js',
  '/vs/base/parts/ipc/node/ipc.mp.js',
  '/vs/workbench/services/extensions/electron-browser/localProcessExtensionHost.js',
  '/vs/workbench/api/node/extensionHostProcess.js',
]

const rpcCodecFunctionNames = new Set([
  'stringifyJsonWithBufferRefs',
  'parseJsonAndRestoreBufferRefs',
  'stringify',
  'safeStringify',
  '_useMixedArgSerialization',
  '_requestJSONArgs',
  '_requestMixedArgs',
])

export const classifyFrame = (frame: CallFrame): BucketId | undefined => {
  const { functionName, url } = frame
  if (!url) {
    return undefined
  }
  if (endsWithAny(url, channelCodecFiles)) {
    if (
      functionName === 'serialize' ||
      functionName === 'get buffer' ||
      functionName === 'createOneByteBuffer' ||
      functionName === 'writeInt32VQL' ||
      // structured-clone transport (microsoft/vscode#330439): JS graph walk before the native clone
      functionName === 'transformStructuredCloneData' ||
      // structured-clone transport without a walk (SimonSiefke/vscode perf/ipc-structured-clone)
      functionName === 'encodeStructuredCloneBody' ||
      functionName === 'encodeBufferMessage' ||
      functionName === 'toExactBytes'
    ) {
      return 'channel.serialize'
    }
    // deserializeStructuredCloneMessage is outermost on the receive path, so its
    // nested transformStructuredCloneData calls count as decode.
    if (
      functionName === 'deserialize' ||
      functionName === 'readIntVQL' ||
      functionName === 'deserializeStructuredCloneMessage' ||
      functionName === 'decodeStructuredCloneBody'
    ) {
      return 'channel.deserialize'
    }
    return undefined
  }
  if (endsWithAny(url, rpcCodecFiles)) {
    if (/^_?deserialize/.test(functionName) || functionName === 'parseJsonAndRestoreBufferRefs') {
      return 'rpc.deserialize'
    }
    if (/^_?serialize/.test(functionName) || rpcCodecFunctionNames.has(functionName)) {
      return 'rpc.serialize'
    }
    return undefined
  }
  if (endsWithAny(url, transportFiles) && functionName === 'send') {
    return 'transport.send'
  }
  return undefined
}

const emptyBuckets = (): Record<BucketId, { samples: number; ms: number }> => {
  const result = {} as Record<BucketId, { samples: number; ms: number }>
  for (const bucket of allBuckets) {
    result[bucket] = { ms: 0, samples: 0 }
  }
  return result
}

const round = (value: number): number => {
  return Math.round(value * 1000) / 1000
}

/**
 * Duration of sample i is the gap to the next sample (DevTools convention).
 * The final sample gets the gap to profile end. Real V8 profiles can contain
 * small negative time deltas; timestamps are made monotonic so a clock
 * backstep does not inflate the following interval.
 */
export const getSampleDurationsUs = (profile: CpuProfile): readonly number[] => {
  const { samples, timeDeltas } = profile
  const timestamps: number[] = []
  let current = profile.startTime
  let monotonic = profile.startTime
  for (let i = 0; i < samples.length; i++) {
    current += timeDeltas[i] ?? 0
    monotonic = Math.max(monotonic, current)
    timestamps.push(monotonic)
  }
  const durations: number[] = []
  for (let i = 0; i < samples.length; i++) {
    const next = i + 1 < samples.length ? timestamps[i + 1] : Math.max(profile.endTime, timestamps[i])
    durations.push(Math.max(0, next - timestamps[i]))
  }
  return durations
}

export const analyzeProfile = (name: string, profile: CpuProfile): ProfileCost => {
  const nodeById = new Map<number, ProfileNode>()
  const parentById = new Map<number, number>()
  for (const node of profile.nodes) {
    nodeById.set(node.id, node)
  }
  for (const node of profile.nodes) {
    for (const child of node.children ?? []) {
      parentById.set(child, node.id)
    }
  }

  // Outermost matching bucket per node, memoized (stacks share prefixes).
  const outermostCache = new Map<number, BucketId | null>()
  const getOutermostBucket = (nodeId: number): BucketId | null => {
    const cached = outermostCache.get(nodeId)
    if (cached !== undefined) {
      return cached
    }
    const chain: number[] = []
    let id: number | undefined = nodeId
    let fromAncestor: BucketId | null | undefined
    while (id !== undefined) {
      const hit = outermostCache.get(id)
      if (hit !== undefined) {
        fromAncestor = hit
        break
      }
      chain.push(id)
      id = parentById.get(id)
    }
    // Resolve from the root side down so the outermost match wins.
    let inherited: BucketId | null = fromAncestor ?? null
    for (let i = chain.length - 1; i >= 0; i--) {
      const node = nodeById.get(chain[i])
      if (inherited === null && node) {
        inherited = classifyFrame(node.callFrame) ?? null
      }
      outermostCache.set(chain[i], inherited)
    }
    return outermostCache.get(nodeId) ?? null
  }

  const durations = getSampleDurationsUs(profile)
  const buckets = emptyBuckets()
  const codecSelf = new Map<string, number>()
  let totalUs = 0
  let idleUs = 0
  for (let i = 0; i < profile.samples.length; i++) {
    const nodeId = profile.samples[i]
    const duration = durations[i]
    totalUs += duration
    const node = nodeById.get(nodeId)
    if (node?.callFrame.functionName === '(idle)') {
      idleUs += duration
      continue
    }
    const bucket = getOutermostBucket(nodeId)
    if (bucket) {
      buckets[bucket].samples++
      buckets[bucket].ms += duration / 1000
      if (bucket !== 'transport.send' && node) {
        const key = `${node.callFrame.functionName || '(anonymous)'} ${basename(node.callFrame.url) || '(native)'}`
        codecSelf.set(key, (codecSelf.get(key) ?? 0) + duration / 1000)
      }
    }
  }

  const roundedBuckets = {} as Record<BucketId, BucketCost>
  for (const bucket of allBuckets) {
    roundedBuckets[bucket] = { ms: round(buckets[bucket].ms), samples: buckets[bucket].samples }
  }
  const codecMs = codecBuckets.reduce((sum, bucket) => sum + buckets[bucket].ms, 0)
  const topCodecFrames = [...codecSelf.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([frame, ms]) => ({ frame, ms: round(ms) }))

  return {
    buckets: roundedBuckets,
    busyMs: round((totalUs - idleUs) / 1000),
    codecMs: round(codecMs),
    idleMs: round(idleUs / 1000),
    name,
    sampleCount: profile.samples.length,
    topCodecFrames,
    totalMs: round(totalUs / 1000),
  }
}

export interface Stats {
  readonly n: number
  readonly mean: number
  readonly median: number
  readonly min: number
  readonly max: number
  readonly stdev: number
}

export const getStats = (values: readonly number[]): Stats => {
  const n = values.length
  if (n === 0) {
    return { max: 0, mean: 0, median: 0, min: 0, n: 0, stdev: 0 }
  }
  const sorted = [...values].sort((a, b) => a - b)
  const mean = values.reduce((a, b) => a + b, 0) / n
  const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2
  const variance = n > 1 ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1) : 0
  return {
    max: round(sorted[n - 1]),
    mean: round(mean),
    median: round(median),
    min: round(sorted[0]),
    n,
    stdev: round(Math.sqrt(variance)),
  }
}

export interface ProcessSummary {
  readonly process: string
  readonly runs: number
  readonly busyMs: Stats
  readonly codecMs: Stats
  readonly codecShareOfBusy: Stats
  readonly buckets: Readonly<Record<BucketId, Stats>>
  readonly topCodecFrames: readonly { readonly frame: string; readonly ms: number }[]
}

export interface CodecCostSummary {
  readonly runs: number
  readonly processes: readonly ProcessSummary[]
  /** Sum over processes, per run. CPU time across processes, not wall clock. */
  readonly allProcessesCodecMs: Stats
  readonly allProcessesBusyMs: Stats
}

/** Profile files are named `<run>.<process>.cpuprofile`. */
export const parseProfileFileName = (fileName: string): { run: string; process: string } | undefined => {
  const match = /^(.+?)\.([^.]+)\.cpuprofile$/.exec(fileName)
  if (!match) {
    return undefined
  }
  return { process: match[2], run: match[1] }
}

export const summarize = (costsByRun: ReadonlyMap<string, readonly ProfileCost[]>): CodecCostSummary => {
  const processNames = new Set<string>()
  for (const costs of costsByRun.values()) {
    for (const cost of costs) {
      processNames.add(cost.name)
    }
  }
  const processes: ProcessSummary[] = []
  for (const process of [...processNames].sort()) {
    const costs = [...costsByRun.values()].flatMap((runCosts) => runCosts.filter((cost) => cost.name === process))
    const buckets = {} as Record<BucketId, Stats>
    for (const bucket of allBuckets) {
      buckets[bucket] = getStats(costs.map((cost) => cost.buckets[bucket].ms))
    }
    const frameTotals = new Map<string, number>()
    for (const cost of costs) {
      for (const { frame, ms } of cost.topCodecFrames) {
        frameTotals.set(frame, (frameTotals.get(frame) ?? 0) + ms)
      }
    }
    processes.push({
      buckets,
      busyMs: getStats(costs.map((cost) => cost.busyMs)),
      codecMs: getStats(costs.map((cost) => cost.codecMs)),
      codecShareOfBusy: getStats(costs.map((cost) => (cost.busyMs === 0 ? 0 : (100 * cost.codecMs) / cost.busyMs))),
      process,
      runs: costs.length,
      topCodecFrames: [...frameTotals.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([frame, ms]) => ({ frame, ms: round(ms / Math.max(1, costs.length)) })),
    })
  }
  const runTotals = [...costsByRun.values()]
  return {
    allProcessesBusyMs: getStats(runTotals.map((costs) => costs.reduce((sum, cost) => sum + cost.busyMs, 0))),
    allProcessesCodecMs: getStats(runTotals.map((costs) => costs.reduce((sum, cost) => sum + cost.codecMs, 0))),
    processes,
    runs: costsByRun.size,
  }
}

const formatStats = (stats: Stats, unit = ''): string => {
  return `${stats.median}${unit} (mean ${stats.mean}, sd ${stats.stdev}, ${stats.min}–${stats.max})`
}

export const formatMarkdown = (summary: CodecCostSummary, title = 'IPC codec cost'): string => {
  const lines: string[] = []
  lines.push(`# ${title}`, '')
  lines.push(`Runs: ${summary.runs}. Values are median ms of sampled CPU time per run (mean, sd, min–max).`, '')
  lines.push(`- **All processes, codec time:** ${formatStats(summary.allProcessesCodecMs, ' ms')}`)
  lines.push(`- **All processes, busy time:** ${formatStats(summary.allProcessesBusyMs, ' ms')}`, '')
  lines.push('| Process | Busy ms | Codec ms | Codec % of busy | channel.ser | channel.de | rpc.ser | rpc.de | transport.send |')
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
  for (const process of summary.processes) {
    const b = process.buckets
    lines.push(
      `| ${process.process} | ${process.busyMs.median} | ${process.codecMs.median} | ${process.codecShareOfBusy.median}% | ${b['channel.serialize'].median} | ${b['channel.deserialize'].median} | ${b['rpc.serialize'].median} | ${b['rpc.deserialize'].median} | ${b['transport.send'].median} |`,
    )
  }
  lines.push('')
  lines.push(
    '`transport.send` (native clone + post of the already-encoded buffer) is listed for context and is **not** included in codec time: a structured-clone transport still pays it, usually more.',
  )
  lines.push('')
  lines.push('## Top codec frames (mean self ms per run)', '')
  for (const process of summary.processes) {
    if (process.topCodecFrames.length === 0) {
      continue
    }
    lines.push(`- **${process.process}:** ${process.topCodecFrames.map(({ frame, ms }) => `\`${frame}\` ${ms}`).join(', ')}`)
  }
  lines.push('')
  return lines.join('\n')
}

export const analyzeDirectory = async (
  directory: string,
): Promise<{ summary: CodecCostSummary; costsByRun: Map<string, ProfileCost[]> }> => {
  const entries = (await readdir(directory)).filter((entry) => entry.endsWith('.cpuprofile')).sort()
  const costsByRun = new Map<string, ProfileCost[]>()
  for (const entry of entries) {
    const parsed = parseProfileFileName(entry)
    if (!parsed) {
      continue
    }
    const profile = JSON.parse(await readFile(join(directory, entry), 'utf8')) as CpuProfile
    const cost = analyzeProfile(parsed.process, profile)
    const list = costsByRun.get(parsed.run) ?? []
    list.push(cost)
    costsByRun.set(parsed.run, list)
  }
  return { costsByRun, summary: summarize(costsByRun) }
}

const main = async (): Promise<void> => {
  const directory = process.argv[2]
  if (!directory) {
    console.error('usage: node src/analyzeIpcCodecCost.ts <directory-with-cpuprofiles>')
    process.exitCode = 1
    return
  }
  const { costsByRun, summary } = await analyzeDirectory(directory)
  const markdown = formatMarkdown(summary)
  await writeFile(join(directory, 'summary.json'), JSON.stringify({ perRun: Object.fromEntries(costsByRun), summary }, null, 2) + '\n')
  await writeFile(join(directory, 'summary.md'), markdown)
  process.stdout.write(markdown)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main()
}
