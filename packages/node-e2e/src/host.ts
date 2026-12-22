// Runs inside the measured Node.js process. The runner drives it through the inspector.
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import type { Scenario, ScenarioRef } from './types.ts'

const errors: unknown[] = []
process.on('uncaughtException', (error) => errors.push(error))
process.on('unhandledRejection', (error) => errors.push(error))
// Keep the process alive when a scenario leaves no active handles between cycles.
setInterval(() => {}, 2 ** 30)

const check = () => {
  if (errors.length) throw errors[0]
}

const refs: readonly ScenarioRef[] = JSON.parse(process.argv[2])
const active: { readonly name: string; readonly scenario: Scenario }[] = []
const skipped: Record<string, string> = {}

const load = async () => {
  for (const { key, name, path } of refs) {
    const module = await import(pathToFileURL(path).href)
    const scenario: Scenario = key === undefined ? module : module.scenarios[key]
    const reason = await scenario.skip?.()
    if (reason) {
      skipped[name] = reason
      continue
    }
    await scenario.setup?.()
    active.push({ name, scenario })
  }
}
const loaded = load()
loaded.catch(() => {})

const nodeE2E = {
  async ready() {
    await loaded
    check()
    return { version: process.version, skipped, active: active.length }
  },
  // One inspector evaluation runs all cycles, so evaluated scripts don't add functions per cycle.
  async run(cycles: number, settle: number) {
    for (const { name, scenario } of active) {
      try {
        for (let cycle = 0; cycle < cycles; cycle++) {
          await scenario.run()
          check()
        }
      } catch (error) {
        throw new Error(`${name}: ${error instanceof Error ? error.stack : error}`)
      }
    }
    // Let close callbacks, exits and short timers finish before the heap is inspected.
    await delay(settle)
    check()
  },
  async teardown() {
    for (const { scenario } of active) await scenario.teardown?.()
  },
}
;(globalThis as any).nodeE2E = nodeE2E
