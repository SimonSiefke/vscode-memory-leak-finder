import { readdirSync, readlinkSync } from 'node:fs'

const getKind = (target: string): string => {
  if (target.startsWith('socket:')) return 'open socket'
  if (target.startsWith('pipe:')) return 'open pipe'
  return target.startsWith('/') ? 'open file' : 'open handle'
}

// Linux only. Files, sockets and pipes that stay open don't always show up in the heap.
export const countOpenFiles = (): Readonly<Record<string, number>> => {
  const counts: Record<string, number> = {}
  if (process.platform !== 'linux') return counts
  for (const fd of readdirSync('/proc/self/fd')) {
    try {
      const kind = getKind(readlinkSync(`/proc/self/fd/${fd}`))
      counts[kind] = (counts[kind] ?? 0) + 1
    } catch {
      // The file descriptor of the folder itself is closed again.
    }
  }
  return counts
}
