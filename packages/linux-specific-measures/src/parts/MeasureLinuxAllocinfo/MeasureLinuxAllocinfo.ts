import { readFile } from 'node:fs/promises'
import { getErrorMessage } from '../GetErrorMessage/GetErrorMessage.ts'

interface Allocation {
  readonly bytes: number
  readonly calls: number
  readonly accurate: boolean
}

export const parseAllocinfo = (raw: string): Record<string, Allocation> => {
  const [version, header, ...lines] = raw.trim().split('\n')
  if (!/^allocinfo - version: [12]\.0$/.test(version) || !header?.startsWith('#') || !lines.length) {
    throw new Error('Expected /proc/allocinfo version 1.0 or 2.0 with allocation counters')
  }

  const sites: Record<string, Allocation> = Object.create(null)
  for (const line of lines) {
    // The full tag includes file:line, optional module and function. Several tags can share a source location.
    const match = /^(-?\d+)\s+(\d+)\s+(.+:\d+ (?:\[.+?\] )?func:\S+)((?: \S+:\S+)*)$/.exec(line.trim())
    if (!match) throw new Error(`Invalid /proc/allocinfo row: ${line}`)
    const [, size, count, location, metadata] = match
    const previous = sites[location]
    const bytes = Number(size) + (previous?.bytes ?? 0)
    const calls = Number(count) + (previous?.calls ?? 0)
    if (!Number.isSafeInteger(bytes) || !Number.isSafeInteger(calls)) throw new Error(`Invalid counters at ${location}`)
    const accurate = previous?.accurate !== false && !metadata.split(' ').includes('accurate:no')
    if (previous || bytes || calls || !accurate) {
      sites[location] = { bytes, calls, accurate }
    }
  }
  return sites
}

export const create = () => {
  if (process.platform !== 'linux') throw new Error('linux-allocinfo requires Linux')
  return []
}

export const start = async () => {
  try {
    const enabled = await readFile('/proc/sys/vm/mem_profiling', 'utf8')
    if (enabled.trim() !== '1') throw new Error('vm.mem_profiling is disabled')
    const sites = parseAllocinfo(await readFile('/proc/allocinfo', 'utf8'))
    return { capturedAt: new Date().toISOString(), sites }
  } catch (error) {
    throw new Error(
      `linux-allocinfo requires CONFIG_MEM_ALLOC_PROFILING, vm.mem_profiling=1 and readable /proc/allocinfo: ${getErrorMessage(error)}`,
    )
  }
}

export const stop = start

export const compare = (before: Awaited<ReturnType<typeof start>>, after: Awaited<ReturnType<typeof start>>) => {
  const locations = new Set([...Object.keys(before.sites), ...Object.keys(after.sites)])
  const rows = []
  for (const location of locations) {
    const a = before.sites[location]
    const b = after.sites[location]
    const beforeBytes = a?.bytes ?? 0
    const afterBytes = b?.bytes ?? 0
    const beforeCalls = a?.calls ?? 0
    const afterCalls = b?.calls ?? 0
    if (beforeBytes === afterBytes && beforeCalls === afterCalls) continue
    rows.push({
      location,
      beforeBytes,
      afterBytes,
      deltaBytes: afterBytes - beforeBytes,
      beforeCalls,
      afterCalls,
      deltaCalls: afterCalls - beforeCalls,
      accurate: a?.accurate !== false && b?.accurate !== false,
    })
  }
  rows.sort((a, b) => b.deltaBytes - a.deltaBytes || b.deltaCalls - a.deltaCalls)
  return {
    scope: 'system-wide',
    startedAt: before.capturedAt,
    endedAt: after.capturedAt,
    rows,
    suspectedLeak: rows.some((row) => row.deltaBytes >= 65536),
  }
}

export const isLeak = (result: ReturnType<typeof compare>) => result.suspectedLeak

export const summary = (result: ReturnType<typeof compare>) => {
  const growing = result.rows.filter((row) => row.deltaBytes > 0)
  const largest = growing.length ? `, largest +${growing[0].deltaBytes} bytes at ${growing[0].location}` : ''
  return `System-wide kernel allocation growth at ${growing.length} ${growing.length === 1 ? 'site' : 'sites'}${largest} (growth is not proof of a leak)`
}
