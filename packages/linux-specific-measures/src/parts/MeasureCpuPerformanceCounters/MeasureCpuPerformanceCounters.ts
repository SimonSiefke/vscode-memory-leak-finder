import type { Dynamic } from '../Types/Types.ts'
import {
  formatCpuPerformanceCountersSummary,
  parsePerfStatOutput,
  toCpuPerformanceCounterRows,
} from '../CpuPerformanceCounters/CpuPerformanceCounters.ts'
import * as PerfStat from '../PerfStat/PerfStat.ts'

interface CpuPerformanceCountersState {
  readonly launchPid: number
  perfSession?: PerfStat.PerfStatSession
}

// The window process id is resolved over DevTools by the main process and passed to start.
export const create = ({ pid }: { pid: number }) => {
  return [
    {
      launchPid: pid,
    },
  ]
}

export const start = async (state: CpuPerformanceCountersState, windowPid?: number | null) => {
  const pid = windowPid ?? state.launchPid
  const perfSession = await PerfStat.startPerfStat(pid)
  state.perfSession = perfSession
  return {
    command: ['perf', ...perfSession.args],
    perfPid: perfSession.process.pid,
    pid,
  }
}

export const stop = async (state: CpuPerformanceCountersState) => {
  if (!state.perfSession) {
    throw new Error('perf stat was not started')
  }
  const result = await PerfStat.stopPerfStat(state.perfSession)
  const counters = parsePerfStatOutput(result.stderr)
  return {
    code: result.code,
    command: ['perf', ...state.perfSession.args],
    perfPid: state.perfSession.process.pid,
    pid: state.perfSession.pid,
    rawOutput: result.stderr,
    signal: result.signal,
    ...counters,
  }
}

export const releaseResources = async (state: CpuPerformanceCountersState) => {
  if (state.perfSession && state.perfSession.process.exitCode === null && !state.perfSession.process.killed) {
    await PerfStat.stopPerfStat(state.perfSession)
  }
}

export const compare = (_before: Dynamic, after: Dynamic) => {
  const metrics = toCpuPerformanceCounterRows(after)
  return {
    isLeak: false,
    metrics,
    raw: {
      after,
      before: _before,
    },
  }
}

export const isLeak = () => {
  return false
}

export const summary = ({ metrics }: Dynamic) => {
  return formatCpuPerformanceCountersSummary(metrics)
}
