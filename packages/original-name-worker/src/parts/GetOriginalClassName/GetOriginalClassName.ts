import type { NodePath } from '@babel/traverse'
import { fallbackScan } from '../FallbackScan/FallbackScan.ts'
import { getEnclosingNames } from '../GetEnclosingNames/GetEnclosingNames.ts'
import { traverseAst } from '../GetTraverse/GetTraverse.ts'
import { isLocationInside } from '../IsLocationInside/IsLocationInside.ts'
import type { ParsedFile } from '../ParsedFile/ParsedFile.ts'
import { parseFile } from '../ParsedFile/ParsedFile.ts'

const LOCATION_UNKNOWN: string = 'unknown'

export const getOriginalClassNameFromParsedFile = (
  parsedFile: ParsedFile,
  originalLine: number,
  originalColumn: number,
  originalFileName: string,
): string => {
  const { ast, code: sourceContent } = parsedFile
  if (!sourceContent || !ast) {
    return LOCATION_UNKNOWN + ' in ' + originalFileName
  }

  let bestPath: NodePath | null = null
  traverseAst(ast, {
    enter(path: NodePath) {
      const { node } = path
      if (!node.loc) {
        return
      }
      if (isLocationInside(node, originalLine, originalColumn)) {
        if (bestPath) {
          const prev = bestPath.node.loc!
          const curr = node.loc
          const prevRange = (prev.end.line - prev.start.line) * 1000 + (prev.end.column - prev.start.column)
          const currRange = (curr.end.line - curr.start.line) * 1000 + (curr.end.column - curr.start.column)
          if (currRange <= prevRange) {
            bestPath = path
          }
        } else {
          bestPath = path
        }
      } else {
        // AST nodes nest by range, so nothing below a node that does not contain the location can contain it.
        path.skip()
      }
    },
  })

  if (!bestPath) {
    const fallback: string = fallbackScan(sourceContent, originalLine)
    return fallback
  }

  const name: string = getEnclosingNames(bestPath, { column: originalColumn, line: originalLine })
  if (name && name !== LOCATION_UNKNOWN) {
    return name
  }
  const fallback: string = fallbackScan(sourceContent, originalLine)
  return fallback
}

export const getOriginalClassName = (
  sourceContent: string,
  originalLine: number,
  originalColumn: number,
  originalFileName: string,
): string => {
  return getOriginalClassNameFromParsedFile(parseFile(sourceContent), originalLine, originalColumn, originalFileName)
}
