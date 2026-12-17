import type { ParsedFileCache } from '../ParsedFile/ParsedFile.ts'
import { getOriginalClassNameFromFile } from '../GetOriginalClassNameFromFile/GetOriginalClassNameFromFile.ts'

export const getOriginalClassNameFromFiles = async (items: readonly any[]) => {
  // Many locations point into the same file: read and parse each file only once per batch.
  const cache: ParsedFileCache = new Map()
  const mapped: string[] = []
  for (const item of items) {
    const resolved = await getOriginalClassNameFromFile(item.codePath, item.line, item.column, cache)
    mapped.push(resolved)
  }
  return mapped
}
