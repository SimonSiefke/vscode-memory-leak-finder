import { VError } from '@lvce-editor/verror'
import { existsSync } from 'node:fs'
import type { ParsedFileCache } from '../ParsedFile/ParsedFile.ts'
import * as GetOriginalConstructorName from '../GetOriginalConstructorName/GetOriginalConstructorName.ts'
import { readParsedFile } from '../ParsedFile/ParsedFile.ts'

export const getOriginalConstructorNameFromFile = async (
  originalCodePath: string,
  originalLine: number,
  originalColumn: number,
  cache: ParsedFileCache = new Map(),
): Promise<string> => {
  try {
    if (originalLine === null || originalColumn === null || !existsSync(originalCodePath)) {
      return ''
    }
    const parsedFile = await readParsedFile(originalCodePath, cache)
    return GetOriginalConstructorName.getOriginalConstructorNameFromParsedFile(parsedFile, originalLine, originalColumn)
  } catch (error) {
    throw new VError(error, `Failed to compute original constructor name for ${originalCodePath}`)
  }
}
