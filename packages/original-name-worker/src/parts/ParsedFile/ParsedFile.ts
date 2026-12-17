import type * as t from '@babel/types'
import { readFile } from 'node:fs/promises'
import { parseAst } from '../ParseAst/ParseAst.ts'

export interface ParsedFile {
  readonly ast: t.File | undefined
  readonly code: string
}

export type ParsedFileCache = Map<string, ParsedFile>

export const parseFile = (code: string): ParsedFile => {
  try {
    return { ast: parseAst(code), code }
  } catch {
    return { ast: undefined, code }
  }
}

export const readParsedFile = async (path: string, cache: ParsedFileCache): Promise<ParsedFile> => {
  const cached = cache.get(path)
  if (cached) {
    return cached
  }
  const code = await readFile(path, 'utf8')
  const parsed = parseFile(code)
  cache.set(path, parsed)
  return parsed
}
