// Runs inside the measured Node.js process. The runner drives it through the inspector.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHost, loadScenarios } from './createHost.ts'
import { measureMemoryGrowth } from './measureMemoryGrowth.ts'
import { countOpenFiles } from './openFiles.ts'
import type { ScenarioRef } from './types.ts'

const errors: unknown[] = []
process.on('uncaughtException', (error) => errors.push(error))
process.on('unhandledRejection', (error) => errors.push(error))
// Keep the process alive when a scenario leaves no active handles between cycles.
setInterval(() => {}, 2 ** 30)

const refs: readonly ScenarioRef[] = JSON.parse(process.argv[2])
const packagesPath = process.argv[3]

const load = async () => {
  const { importPackage } = packagesPath
    ? await import(pathToFileURL(join(packagesPath, 'importPackage.js')).href)
    : { importPackage: (name: string) => import(name) }
  return loadScenarios(await import(pathToFileURL(refs[0].path).href), refs, importPackage)
}

const loaded = load()

;(globalThis as any).nodeE2E = {
  ...createHost(process.version, errors, loaded),
  countOpenFiles,
  async memory(windowMs: number) {
    const { active } = await loaded
    return measureMemoryGrowth(active, errors, windowMs)
  },
}
