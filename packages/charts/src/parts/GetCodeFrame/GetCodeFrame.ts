import { codeFrameColumns } from '@babel/code-frame'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as Root from '../Root/Root.ts'

interface ParseStackLineResult {
  column: number
  filePath: string
  line: number
}

const parseStackLine = (line: string): ParseStackLineResult | null => {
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

const findSourceFile = async (relativePath: string, sourcesHash: string | null | undefined): Promise<string | null> => {
  const sourcesDir = join(Root.root, '.vscode-sources')
  if (!existsSync(sourcesDir)) {
    return null
  }

  if (sourcesHash) {
    const sourceFilePath = join(sourcesDir, sourcesHash, relativePath)
    if (existsSync(sourceFilePath)) {
      return sourceFilePath
    }
    return null
  }

  return null
}

export const getCodeFrame = async (stackLine: string, sourcesHash?: string | null, highlight = false): Promise<string | null> => {
  const parsed = parseStackLine(stackLine)
  if (!parsed) {
    return null
  }

  const { column, filePath, line } = parsed
  const sourceFilePath = await findSourceFile(filePath, sourcesHash)
  if (!sourceFilePath) {
    return null
  }

  try {
    const rawLines = readFileSync(sourceFilePath, 'utf8')
    const sourceLine = rawLines.split(/\r\n|[\n\r\u2028\u2029]/)[line - 1] ?? ''
    const indentation = sourceLine.match(/^[ \t]*/)?.[0] ?? ''
    // Some source maps point at the start of an indented line. Anchor those carets to the first visible character.
    const sourceColumn = column === 0 && indentation.length < sourceLine.length ? indentation.length : column
    const precedingIndentation = indentation.slice(0, sourceColumn)
    const displayColumn = sourceColumn + precedingIndentation.replaceAll('\t', '  ').length - precedingIndentation.length
    const source = rawLines.replace(/^[ \t]+/gm, (indent) => indent.replaceAll('\t', '  '))
    const location = {
      start: {
        // Source-map columns are zero based; Babel columns are one based.
        column: displayColumn + 1,
        line,
      },
    }
    const codeFrame = codeFrameColumns(source, location, {
      // Force color so report generation can turn Babel's token colors into
      // HTML classes even when the report is generated without a TTY.
      forceColor: highlight,
      highlightCode: highlight,
      linesAbove: 7,
      linesBelow: 2,
    })
    return codeFrame
  } catch {
    return null
  }
}
