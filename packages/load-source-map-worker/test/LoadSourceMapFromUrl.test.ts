import { expect, test } from '@jest/globals'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadSourceMap } from '../src/parts/LoadSourceMapFromUrl/LoadSourceMapFromUrl.ts'
import { getSourcesCompleteMarkerPath } from '../src/parts/NormalizeSourceMap/NormalizeSourceMap.ts'
import * as Root from '../src/parts/Root/Root.ts'

test('restores extracted source files when the normalized source map cache hits', async () => {
  const hash = `source-map-cache-test-${process.pid}-${Date.now()}`
  const sourceMapDir = join(Root.root, '.vscode-source-maps')
  const sourcesDir = join(Root.root, '.vscode-sources', hash)
  const normalizedPath = join(sourceMapDir, `${hash}.js.map`)
  const originalPath = `${normalizedPath}.original`
  const sourcePath = join(sourcesDir, 'src', 'quickDiffModel.ts')
  await mkdir(sourceMapDir, { recursive: true })
  await mkdir(join(sourcesDir, 'src'), { recursive: true })
  try {
    await writeFile(normalizedPath, JSON.stringify({ version: 3, sources: ['src/quickDiffModel.ts'], sourcesContent: [] }))
    await writeFile(
      originalPath,
      JSON.stringify({ version: 3, sources: ['src/quickDiffModel.ts'], sourcesContent: ['const restoredSource = true'] }),
    )
    expect(existsSync(sourcePath)).toBe(false)

    const sourceMap = await loadSourceMap('unused-on-cache-hit', hash)

    expect(sourceMap.sources).toEqual(['src/quickDiffModel.ts'])
    expect(await readFile(sourcePath, 'utf8')).toBe('const restoredSource = true')
    expect(existsSync(getSourcesCompleteMarkerPath(originalPath))).toBe(true)
  } finally {
    await rm(normalizedPath, { force: true })
    await rm(originalPath, { force: true })
    await rm(sourcesDir, { recursive: true, force: true })
    await rm(`${sourcesDir}.complete`, { force: true })
  }
})

test('does not rebuild extracted source files once they are complete', async () => {
  const hash = `source-map-cache-test-complete-${process.pid}-${Date.now()}`
  const sourceMapDir = join(Root.root, '.vscode-source-maps')
  const sourcesDir = join(Root.root, '.vscode-sources', hash)
  const normalizedPath = join(sourceMapDir, `${hash}.js.map`)
  const originalPath = `${normalizedPath}.original`
  const sourcePath = join(sourcesDir, 'src', 'quickDiffModel.ts')
  await mkdir(sourceMapDir, { recursive: true })
  try {
    await writeFile(normalizedPath, JSON.stringify({ version: 3, sources: ['src/quickDiffModel.ts'], sourcesContent: [] }))
    await writeFile(
      originalPath,
      JSON.stringify({ version: 3, sources: ['src/quickDiffModel.ts'], sourcesContent: ['const restoredSource = true'] }),
    )
    await loadSourceMap('unused-on-cache-hit', hash)
    await writeFile(sourcePath, 'const untouched = true')
    const normalizedBefore = await readFile(normalizedPath, 'utf8')

    const sourceMap = await loadSourceMap('unused-on-cache-hit', hash)

    expect(sourceMap.sources).toEqual(['src/quickDiffModel.ts'])
    expect(await readFile(sourcePath, 'utf8')).toBe('const untouched = true')
    expect(await readFile(normalizedPath, 'utf8')).toBe(normalizedBefore)
  } finally {
    await rm(normalizedPath, { force: true })
    await rm(originalPath, { force: true })
    await rm(sourcesDir, { recursive: true, force: true })
    await rm(`${sourcesDir}.complete`, { force: true })
  }
})

test('uses the normalized source map when a failed download left an empty original behind', async () => {
  const hash = `source-map-cache-test-empty-original-${process.pid}-${Date.now()}`
  const sourceMapDir = join(Root.root, '.vscode-source-maps')
  const normalizedPath = join(sourceMapDir, `${hash}.js.map`)
  const originalPath = `${normalizedPath}.original`
  await mkdir(sourceMapDir, { recursive: true })
  try {
    await writeFile(normalizedPath, JSON.stringify({ mappings: [], sources: [], version: '3' }))
    await writeFile(originalPath, '')

    const sourceMap = await loadSourceMap('unused-on-cache-hit', hash)

    expect(sourceMap).toEqual({ mappings: [], sources: [], version: '3' })
    expect(existsSync(originalPath)).toBe(false)
  } finally {
    await rm(normalizedPath, { force: true })
    await rm(originalPath, { force: true })
  }
})
