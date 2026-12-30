import { VError } from '@lvce-editor/verror'
import { existsSync } from 'node:fs'
import { basename } from 'node:path'
import type { ParsedFileCache } from '../ParsedFile/ParsedFile.ts'
import * as GetOriginalClassName from '../GetOriginalClassName/GetOriginalClassName.ts'
import { readParsedFile } from '../ParsedFile/ParsedFile.ts'

export const getOriginalClassNameFromFile = async (
  originalCodePath: string,
  originalLine: number,
  originalColumn: number,
  cache: ParsedFileCache = new Map(),
) => {
  try {
    if (originalLine === null || originalColumn === null || !existsSync(originalCodePath)) {
      return ''
    }
    const parsedFile = await readParsedFile(originalCodePath, cache)
    const baseName = basename(originalCodePath)
    const originalClassName: string = GetOriginalClassName.getOriginalClassNameFromParsedFile(
      parsedFile,
      originalLine,
      originalColumn,
      baseName,
    )
    return originalClassName
  } catch (error) {
    throw new VError(error, `Failed to compute original name for ${originalCodePath}`)
  }
}
