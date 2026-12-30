import { SourceMap } from 'node:module'
import type { Session } from '../Session/Session.ts'

interface Caller {
  location: string
  originalLocation?: string
}

// Read only inline maps for outstanding callers, outside the measurement window.
export const resolveCallers = async (session: Session, callers: Caller[]) => {
  const pending = new Map<string, { row: Caller; line: number; column: number }[]>()
  for (const row of callers) {
    const match = row.location.match(/^(.+\.js):(\d+):(\d+)$/)
    if (!match) continue
    const rows = pending.get(match[1]) ?? []
    rows.push({ row, line: Number(match[2]) - 1, column: Number(match[3]) - 1 })
    pending.set(match[1], rows)
  }
  if (!pending.size || !session.on || !session.off) return
  const onScript = ({ params }: { params: { url: string; sourceMapURL?: string } }) => {
    const rows = pending.get(params.url)
    if (!rows || !params.sourceMapURL?.startsWith('data:application/json;base64,')) return
    try {
      const map = new SourceMap(JSON.parse(Buffer.from(params.sourceMapURL.split(',')[1], 'base64').toString()))
      for (const { row, line, column } of rows) {
        const entry = map.findEntry(line, column)
        if ('originalSource' in entry && entry.originalSource) {
          row.originalLocation = `${entry.originalSource}:${entry.originalLine + 1}:${entry.originalColumn + 1}`
        }
      }
    } catch {
      /* Keep generated locations for malformed or unsupported maps. */
    }
  }
  session.on('Debugger.scriptParsed', onScript)
  try {
    await session.invoke('Debugger.enable')
  } finally {
    session.off('Debugger.scriptParsed', onScript)
    await session.invoke('Debugger.disable')
  }
}
