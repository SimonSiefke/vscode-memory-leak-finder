// Runs inside the measured Bun process. Bun's inspector speaks another protocol, so the runner sends expressions over a socket.
import { gcAndSweep, heapStats } from 'bun:jsc'
import { writeFileSync } from 'node:fs'
import { Socket } from 'node:net'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHost, loadScenarios } from './createHost.ts'
import { measureMemoryGrowth } from './measureMemoryGrowth.ts'
import { countOpenFiles } from './openFiles.ts'
import type { ScenarioRef } from './types.ts'

const errors: unknown[] = []
process.on('uncaughtException', (error) => errors.push(error))
process.on('unhandledRejection', (error) => errors.push(error))

const refs: readonly ScenarioRef[] = JSON.parse(process.argv[2])
const packagesPath = process.argv[3]

const load = async () => {
  const { importPackage } = packagesPath
    ? await import(pathToFileURL(join(packagesPath, 'importPackage.js')).href)
    : { importPackage: (name: string) => import(name) }
  return loadScenarios(await import(pathToFileURL(refs[0].path).href), refs, importPackage)
}

// Native memory is allocated with mimalloc, which counts the bytes in use. The resident set size is much noisier.
const readMemory = () => {
  const { extraMemorySize, heapSize, mimalloc } = heapStats()
  const native = mimalloc.malloc_normal.current + mimalloc.malloc_huge.current
  return [heapSize - extraMemorySize, native, process.memoryUsage.rss()]
}

const loaded = load()

;(globalThis as any).nodeE2E = {
  ...createHost(Bun.version_with_sha, errors, loaded),
  countOpenFiles,
  collectGarbage: gcAndSweep,
  writeSnapshot(path: string) {
    writeFileSync(path, Bun.generateHeapSnapshot('v8'))
  },
  async memory(windowMs: number) {
    const { active } = await loaded
    return measureMemoryGrowth(active, errors, windowMs, gcAndSweep, readMemory)
  },
}

const socket = new Socket({ fd: 3 })
let buffered = ''
socket.setEncoding('utf8')
socket.on('data', async (chunk) => {
  buffered += chunk
  const lines = buffered.split('\n')
  buffered = lines.pop()!
  for (const line of lines) {
    const { expression, id } = JSON.parse(line)
    try {
      socket.write(JSON.stringify({ id, value: await (0, eval)(expression) }) + '\n')
    } catch (error) {
      socket.write(JSON.stringify({ id, error: String(error instanceof Error ? (error.stack ?? error) : error) }) + '\n')
    }
  }
})
