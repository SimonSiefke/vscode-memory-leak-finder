import type { Scenario } from './types.ts'

export interface ActiveScenario {
  readonly name: string
  readonly scenario: Scenario
}

export interface LoadedScenarios {
  readonly active: readonly ActiveScenario[]
  readonly skipped: Readonly<Record<string, string>>
}

// The runner calls this object through the inspector, in Node.js and in the browser.
export const createHost = (version: string, errors: readonly unknown[], loaded: Promise<LoadedScenarios>) => {
  const check = () => {
    if (errors.length) throw errors[0]
  }
  loaded.catch(() => {})
  return {
    async ready() {
      const { active, skipped } = await loaded
      check()
      return { version, skipped, active: active.length }
    },
    // One inspector evaluation runs all cycles, so evaluated scripts don't add functions per cycle.
    async run(cycles: number, settle: number, runCycle?: (item: ActiveScenario) => unknown) {
      const { active } = await loaded
      for (const item of active) {
        const { name, scenario } = item
        try {
          for (let cycle = 0; cycle < cycles; cycle++) {
            if (runCycle) await runCycle(item)
            else await scenario.run()
            check()
          }
        } catch (error) {
          throw new Error(`${name}: ${error instanceof Error ? error.stack : error}`)
        }
      }
      // Let close callbacks, exits and short timers finish before the heap is inspected.
      await new Promise<void>((resolve) => setTimeout(resolve, settle))
      check()
    },
    async teardown() {
      const { active } = await loaded
      for (const { scenario } of active) await scenario.teardown?.()
    },
  }
}

interface ScenarioModule extends Scenario {
  readonly scenarios?: Readonly<Record<string, Scenario>>
  load?(importPackage: (name: string) => Promise<any>): void | Promise<void>
}

// All given scenarios are from the same file.
export const loadScenarios = async (
  module: ScenarioModule,
  refs: readonly { readonly name: string; readonly key?: string }[],
  importPackage: (name: string) => Promise<any>,
): Promise<LoadedScenarios> => {
  const active: ActiveScenario[] = []
  const skipped: Record<string, string> = {}
  await module.load?.(importPackage)
  for (const { key, name } of refs) {
    const scenario: Scenario = key === undefined ? module : module.scenarios![key]
    const reason = await scenario.skip?.()
    if (reason) {
      skipped[name] = reason
      continue
    }
    await scenario.setup?.()
    active.push({ name, scenario })
  }
  return { active, skipped }
}
