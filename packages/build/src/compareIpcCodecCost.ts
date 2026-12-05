import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { analyzeDirectory, type ProfileCost } from './analyzeIpcCodecCost.ts'

/**
 * Compares two measureIpcCodecCost output directories (baseline vs candidate).
 *
 * Per process and summed over processes, reports the median of busy time,
 * codec time and transport time, the relative change of the medians, and a
 * seeded 95% bootstrap interval for that change. Runs are treated as
 * independent samples; interleave baseline and candidate launches so drift
 * affects both equally.
 *
 * Usage: node src/compareIpcCodecCost.ts <baseline-dir> <candidate-dir> [--out comparison.md]
 */

export type Metric = 'busyMs' | 'codecMs' | 'transportMs'

const metrics: readonly Metric[] = ['busyMs', 'codecMs', 'transportMs']

export const median = (values: readonly number[]): number => {
  if (values.length === 0) {
    return Number.NaN
  }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** Mulberry32, so reported intervals are reproducible. */
const createRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const resample = (values: readonly number[], random: () => number): number[] => {
  return values.map(() => values[Math.floor(random() * values.length)])
}

/** Relative change of medians (candidate / baseline - 1) with a percentile bootstrap interval. */
export const compareSamples = (
  baseline: readonly number[],
  candidate: readonly number[],
  iterations = 20_000,
  seed = 0x1c0dec,
): { baselineMedian: number; candidateMedian: number; change: number; low: number; high: number } => {
  const baselineMedian = median(baseline)
  const candidateMedian = median(candidate)
  const change = candidateMedian / baselineMedian - 1
  const random = createRandom(seed)
  const changes: number[] = []
  for (let i = 0; i < iterations; i++) {
    const b = median(resample(baseline, random))
    const c = median(resample(candidate, random))
    if (b > 0) {
      changes.push(c / b - 1)
    }
  }
  changes.sort((a, b) => a - b)
  return {
    baselineMedian,
    candidateMedian,
    change,
    high: changes[Math.floor(0.975 * (changes.length - 1))] ?? Number.NaN,
    low: changes[Math.floor(0.025 * (changes.length - 1))] ?? Number.NaN,
  }
}

const metricOf = (cost: ProfileCost, metric: Metric): number => {
  if (metric === 'transportMs') {
    return cost.buckets['transport.send'].ms
  }
  return cost[metric]
}

export const collectSamples = (costsByRun: ReadonlyMap<string, readonly ProfileCost[]>): Map<string, Record<Metric, number[]>> => {
  const result = new Map<string, Record<Metric, number[]>>()
  const ensure = (process: string): Record<Metric, number[]> => {
    let entry = result.get(process)
    if (!entry) {
      entry = { busyMs: [], codecMs: [], transportMs: [] }
      result.set(process, entry)
    }
    return entry
  }
  for (const costs of costsByRun.values()) {
    const all = ensure('all processes')
    for (const metric of metrics) {
      all[metric].push(costs.reduce((sum, cost) => sum + metricOf(cost, metric), 0))
    }
    for (const cost of costs) {
      const entry = ensure(cost.name)
      for (const metric of metrics) {
        entry[metric].push(metricOf(cost, metric))
      }
    }
  }
  return result
}

const formatPercent = (value: number): string => {
  if (!Number.isFinite(value)) {
    return 'n/a'
  }
  const percent = value * 100
  return `${percent > 0 ? '+' : ''}${percent.toFixed(1)}%`
}

const round = (value: number): string => (Number.isFinite(value) ? value.toFixed(1) : 'n/a')

export const formatComparison = (
  baseline: Map<string, Record<Metric, number[]>>,
  candidate: Map<string, Record<Metric, number[]>>,
  labels: { baseline: string; candidate: string },
): string => {
  const lines: string[] = []
  lines.push(`# IPC codec cost: ${labels.candidate} vs ${labels.baseline}`, '')
  const anyBaseline = baseline.get('all processes')
  const anyCandidate = candidate.get('all processes')
  lines.push(
    `Runs: ${anyBaseline?.busyMs.length ?? 0} ${labels.baseline}, ${anyCandidate?.busyMs.length ?? 0} ${labels.candidate}. Median ms per run; change of medians with a 95% bootstrap interval.`,
    '',
  )
  lines.push('| Process | Metric | Baseline | Candidate | Change | 95% interval |')
  lines.push('| --- | --- | ---: | ---: | ---: | --- |')
  const processes = ['all processes', ...[...baseline.keys()].filter((name) => name !== 'all processes').sort()]
  for (const process of processes) {
    const b = baseline.get(process)
    const c = candidate.get(process)
    if (!b || !c) {
      continue
    }
    for (const metric of metrics) {
      const result = compareSamples(b[metric], c[metric])
      lines.push(
        `| ${process} | ${metric.replace('Ms', '')} | ${round(result.baselineMedian)} | ${round(result.candidateMedian)} | ${formatPercent(result.change)} | ${formatPercent(result.low)} … ${formatPercent(result.high)} |`,
      )
    }
  }
  lines.push('')
  lines.push(
    '`busy` is all non-idle sampled CPU time and is the net measure: native structured-clone work on the receiving side has no JavaScript frame and only shows up there. `codec` is JS-side encode/decode; `transport` is the protocol `send` call including the native clone of what is sent.',
  )
  lines.push('')
  return lines.join('\n')
}

const main = async (): Promise<void> => {
  const args = process.argv.slice(2)
  const outIndex = args.indexOf('--out')
  const out = outIndex === -1 ? undefined : args[outIndex + 1]
  const positional = args.filter((_arg, index) => outIndex === -1 || (index !== outIndex && index !== outIndex + 1))
  const [baselineDir, candidateDir] = positional
  if (!baselineDir || !candidateDir) {
    console.error('usage: node src/compareIpcCodecCost.ts <baseline-dir> <candidate-dir> [--out comparison.md]')
    process.exitCode = 1
    return
  }
  const baseline = await analyzeDirectory(baselineDir)
  const candidate = await analyzeDirectory(candidateDir)
  const markdown = formatComparison(collectSamples(baseline.costsByRun), collectSamples(candidate.costsByRun), {
    baseline: 'baseline',
    candidate: 'candidate',
  })
  if (out) {
    await writeFile(out, markdown)
  }
  process.stdout.write(markdown)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main()
}
