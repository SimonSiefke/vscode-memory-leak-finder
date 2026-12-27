// Runs inside the measured Node.js process. The runner drives it through the inspector.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createStoreTracker } from './asyncLocalStorageSurvivors.ts'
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
const host = createHost(process.version, errors, loaded)
let tracker: ReturnType<typeof createStoreTracker> | undefined

;(globalThis as any).nodeE2E = {
  ...host,
  run(cycles: number, settle: number) {
    return host.run(cycles, settle, tracker?.run)
  },
  trackStores() {
    tracker = createStoreTracker()
  },
  storeSurvivors() {
    if (!tracker) throw new Error('Store tracking was not started')
    const result = tracker.finish()
    tracker = undefined
    return result
  },
  countOpenFiles,
  async memory(windowMs: number) {
    const { active } = await loaded
    return measureMemoryGrowth(active, errors, windowMs)
  },
}
