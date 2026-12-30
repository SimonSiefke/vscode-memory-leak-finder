import { AsyncLocalStorage } from 'node:async_hooks'
import type { ActiveScenario } from './createHost.ts'

export interface StoreSurvivors {
  readonly name: string
  readonly survivors: number
  readonly survivingCycles: readonly number[]
}

// Runs in the measured process. Each store stands in for one request's context.
export const createStoreTracker = () => {
  const storage = new AsyncLocalStorage<object>()
  const stores = new Map<string, WeakRef<object>[]>()

  const run = ({ name, scenario }: ActiveScenario) => {
    let refs = stores.get(name)
    if (!refs) {
      refs = []
      stores.set(name, refs)
    }
    const store = {}
    refs.push(new WeakRef(store))
    return storage.run(store, () => scenario.run())
  }

  // Dereferencing keeps an object alive until the end of the current job.
  // Read only after the runner has settled and collected garbage twice.
  const finish = (): StoreSurvivors[] => {
    const rows: StoreSurvivors[] = []
    for (const [name, refs] of stores) {
      const survivingCycles = []
      for (const [index, ref] of refs.entries()) {
        if (ref.deref()) survivingCycles.push(index + 1)
      }
      rows.push({ name, survivors: survivingCycles.length, survivingCycles })
    }
    storage.disable()
    return rows
  }

  return { run, finish }
}
