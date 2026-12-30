interface ParseStackLineResult {
  column: number
  filePath: string
  line: number
}

export const parseStackLine = (line: string): ParseStackLineResult | null => {
  // Format: "src/vs/editor/contrib/find/browser/findWidget.ts:381:69"
  const match = line
    .trim()
    .replace(/^at\s+/, '')
    .replace(/^.*\((.*)\)$/, '$1')
    .match(/^(.+):(\d+):(\d+)$/)
  if (!match) {
    return null
  }
  const [, filePath, lineStr, columnStr] = match
  return {
    column: Number.parseInt(columnStr, 10),
    filePath,
    line: Number.parseInt(lineStr, 10),
  }
}
