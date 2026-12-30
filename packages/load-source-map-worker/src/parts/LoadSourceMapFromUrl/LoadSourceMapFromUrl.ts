import { existsSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { downloadSourceMap } from '../DownloadSourceMap/DownloadSourceMap.ts'
import { emptySourceMap } from '../EmptySourceMap/EmptySourceMap.ts'
import { isNotFoundOrNotAvailableMessage } from '../IsNotFoundOrNotAvailableMessage/IsNotFoundOrNotAvailableMessage.ts'
import { getSourcesCompleteMarkerPath, normalizeSourceMap } from '../NormalizeSourceMap/NormalizeSourceMap.ts'
import { readJson } from '../ReadJson/ReadJson.ts'
import * as Root from '../Root/Root.ts'

const isNotFoundOrNotAvailableError = (error: unknown): boolean => {
  return Boolean(error && error instanceof Error && isNotFoundOrNotAvailableMessage(error.message))
}

export const loadSourceMap = async (url: string, hash: string): Promise<any> => {
  const outFileName = `${hash}.js.map`
  const outFilePath = join(Root.root, '.vscode-source-maps', outFileName)
  const originalPath = join(Root.root, '.vscode-source-maps', outFileName + '.original')
  if (!existsSync(outFilePath)) {
    try {
      await downloadSourceMap(url, originalPath)
      await normalizeSourceMap(originalPath, outFilePath)
    } catch (error) {
      if (isNotFoundOrNotAvailableError(error)) {
        await rm(originalPath, { force: true })
        await writeFile(outFilePath, JSON.stringify(emptySourceMap))
      } else {
        throw error
      }
    }
  } else if (existsSync(originalPath) && !existsSync(getSourcesCompleteMarkerPath(originalPath))) {
    // The normalized map and extracted sources are cached separately. Rebuild
    // the extracted files from the original map when the normalized cache hits
    // so a partial source cache restore cannot leave reports without frames.
    // Once all sources are extracted, the marker lets later runs skip this
    // rebuild, which rewrites thousands of files and takes several seconds.
    try {
      await normalizeSourceMap(originalPath, outFilePath)
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error
      }
      // Older runs left an empty original behind when the download failed
      // (for example a 404 from the source map CDN), and caches may still hold
      // one. The normalized map is already usable, so drop the broken original.
      await rm(originalPath, { force: true })
    }
  }
  const data = await readJson(outFilePath)
  return data
}
