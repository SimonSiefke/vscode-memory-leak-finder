import { mkdir, writeFile } from 'node:fs/promises'
import path, { basename, dirname, join, resolve } from 'node:path'
import { cleanSource } from '../CleanSource/CleanSource.ts'
import { readJson } from '../ReadJson/ReadJson.ts'

const getSourcesPath = (originalPath: string): string => {
  const outDirName = path.dirname(path.dirname(originalPath))
  const hash = basename(originalPath).replace('.js.map.original', '')
  return join(outDirName, '.vscode-sources', hash)
}

/**
 * Written after every source of the map has been extracted. It sits next to the
 * sources folder rather than inside it, so it can't collide with a source path.
 */
export const getSourcesCompleteMarkerPath = (originalPath: string): string => {
  return `${getSourcesPath(originalPath)}.complete`
}

export const normalizeSourceMap = async (originalPath: string, outFilePath: string): Promise<void> => {
  const data = await readJson(originalPath)
  const cleanSources = data.sources.map(cleanSource)
  const sourcesPath = getSourcesPath(originalPath)
  if (data.sourcesContent) {
    for (let i = 0; i < data.sourcesContent.length; i++) {
      const source = cleanSources[i]
      const sourcePath = resolve(sourcesPath, source)
      if (!sourcePath.startsWith(sourcesPath)) {
        throw new Error(`cannot write to file outside of source: ${sourcePath}`)
      }
      if (sourcePath === sourcesPath) {
        throw new Error(`cannot write source to directory ${sourcePath}`)
      }
      await mkdir(dirname(sourcePath), { recursive: true })
      await writeFile(sourcePath, data.sourcesContent[i])
    }
  }

  const newData = {
    ...data,
    sources: cleanSources,
    sourcesContent: [],
  }
  await writeFile(outFilePath, JSON.stringify(newData, null, 2) + '\n')
  const markerPath = getSourcesCompleteMarkerPath(originalPath)
  await mkdir(dirname(markerPath), { recursive: true })
  await writeFile(markerPath, '')
  // TODO clean names also, some names dont seems to be quite correct
}
