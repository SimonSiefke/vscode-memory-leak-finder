import { createHmac, randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { setTimeout } from 'node:timers/promises'
import { getErrorMessage } from '../GetErrorMessage/GetErrorMessage.ts'

const path = '/sys/kernel/debug/kmemleak'
// Both snapshots run in one worker. Keep kernel addresses out of IPC and saved artifacts.
const key = randomBytes(32)

export const parseKmemleak = (raw: string) => {
  if (!raw.trim()) return []
  return raw
    .trimEnd()
    .split(/\n(?=unreferenced object)/)
    .map((block) => {
      const [header, task, ...lines] = block.split('\n')
      const object = /^unreferenced object(?: \((phys|percpu)\))? (0x[\da-f]+) \(size (\d+)\):$/i.exec(header)
      const allocation = /^  comm "(.*)", pid (-?\d+), jiffies (\d+)(?: \(age .+\))?$/.exec(task)
      const trace = lines.findIndex((line) => /^  backtrace(?: \(crc [\da-f]+\))?:$/i.test(line))
      if (!object || !allocation || trace === -1) throw new Error('Malformed kmemleak report')
      const [, kind = 'virtual', address, size] = object
      const [, comm, pid, jiffies] = allocation
      const bytes = Number(size)
      if (!Number.isSafeInteger(bytes) || !Number.isSafeInteger(Number(pid))) throw new Error('Invalid kmemleak counters')
      // An address can be reused. Jiffies identify the allocation time, while the displayed age and CRC may change.
      const id = createHmac('sha256', key).update(`${kind}:${address}:${jiffies}:${size}`).digest('hex')
      const stack = lines
        .slice(trace + 1)
        .filter((line) => line.trim())
        .map((line) => {
          if (!line.startsWith('    ')) throw new Error('Malformed kmemleak backtrace')
          const symbol = line.trim().replace(/^\[<[^>]+>\]\s*/, '')
          return /^(?:0x)?[\da-f]{8,}$/i.test(symbol) ? '<unknown>' : symbol
        })
      return { id, kind, bytes, comm, pid: Number(pid), stack }
    })
}

export const create = () => {
  if (process.platform !== 'linux') throw new Error('linux-kmemleak requires Linux')
  return []
}

export const start = async () => {
  try {
    // A changed checksum can defer reporting until the next scan. Allow for the kernel's five-second minimum age.
    await writeFile(path, 'scan', { flag: 'r+' })
    await setTimeout(5100)
    await writeFile(path, 'scan', { flag: 'r+' })
    const objects = parseKmemleak(await readFile(path, 'utf8'))
    return { capturedAt: new Date().toISOString(), objects }
  } catch (error) {
    throw new Error(`linux-kmemleak requires CONFIG_DEBUG_KMEMLEAK and read/write access to ${path}: ${getErrorMessage(error)}`)
  }
}

export const stop = start

export const compare = (before: Awaited<ReturnType<typeof start>>, after: Awaited<ReturnType<typeof start>>) => {
  const baseline = new Set(before.objects.map((object) => object.id))
  const rows = after.objects.filter((object) => !baseline.has(object.id)).sort((a, b) => b.bytes - a.bytes)
  return {
    scope: 'system-wide',
    startedAt: before.capturedAt,
    endedAt: after.capturedAt,
    beforeCount: before.objects.length,
    afterCount: after.objects.length,
    newBytes: rows.reduce((sum, row) => sum + row.bytes, 0),
    rows,
    suspectedLeak: rows.length > 0,
  }
}

export const isLeak = (result: ReturnType<typeof compare>) => result.suspectedLeak

export const summary = (result: ReturnType<typeof compare>) =>
  `System-wide kmemleak scan: ${result.rows.length} newly reported unreferenced ${result.rows.length === 1 ? 'object' : 'objects'} (${result.newBytes} bytes)`
