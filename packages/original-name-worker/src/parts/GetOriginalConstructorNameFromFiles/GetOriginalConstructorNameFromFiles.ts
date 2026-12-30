import type { ParsedFileCache } from '../ParsedFile/ParsedFile.ts'
import { getOriginalConstructorNameFromFile } from '../GetOriginalConstructorNameFromFile/GetOriginalConstructorNameFromFile.ts'

export const getOriginalConstructorNameFromFiles = async (items: readonly any[]): Promise<readonly string[]> => {
  // Many locations point into the same file: read and parse each file only once per batch.
  const cache: ParsedFileCache = new Map()
  const mapped: string[] = []
  for (const item of items) {
    const resolved = await getOriginalConstructorNameFromFile(item.codePath, item.line, item.column, cache)
    mapped.push(resolved)
  }
  return mapped
}
