import { setTimeout as delay } from 'node:timers/promises'
import type { ActiveScenario } from './createHost.ts'
import type { MemoryGrowth } from './types.ts'

/** Returns the bytes in the JavaScript heap, in external or native memory, and in the resident set. */
export type ReadMemory = () => readonly number[]

const readNodeMemory: ReadMemory = () => {
  const { external, heapUsed, rss } = process.memoryUsage()
  return [heapUsed, external, rss]
}

const measureScenario = async (
  { name, scenario }: ActiveScenario,
  errors: readonly unknown[],
  windowMs: number,
  collectGarbage: () => void,
  readMemory: ReadMemory,
): Promise<MemoryGrowth> => {
  // Several collections, with turns in between, so that finalizers and weak callbacks can run.
  const sample = async () => {
    for (let index = 0; index < 3; index++) {
      await delay(15)
      collectGarbage()
    }
    return readMemory()
  }
  const loop = async (cycles: number) => {
    for (let cycle = 0; cycle < cycles; cycle++) {
      await scenario.run()
      if (errors.length) throw errors[0]
    }
  }
  await loop(3)
  const start = performance.now()
  await loop(5)
  const cycles = Math.min(3000, Math.max(15, Math.round((windowMs * 5) / (performance.now() - start))))
  await loop(cycles)
  const samples = [await sample()]
  for (let index = 0; index < 3; index++) {
    await loop(cycles)
    samples.push(await sample())
  }
  // A leak grows in every window. Caches and lazy cleanup only grow in some of them.
  const [heap, external, rss] = [0, 1, 2].map((kind) =>
    Math.round(Math.min(...samples.slice(1).map((values, index) => values[kind] - samples[index][kind])) / cycles),
  )
  return { name, cycles, heap, external, rss }
}

// Runs inside the measured process. Node.js needs --expose-gc.
export const measureMemoryGrowth = async (
  active: readonly ActiveScenario[],
  errors: readonly unknown[],
  windowMs: number,
  collectGarbage: () => void = () => (globalThis as any).gc(),
  readMemory: ReadMemory = readNodeMemory,
): Promise<readonly MemoryGrowth[]> => {
  const results: MemoryGrowth[] = []
  for (const item of active) {
    try {
      results.push(await measureScenario(item, errors, windowMs, collectGarbage, readMemory))
    } catch (error) {
      throw new Error(`${item.name}: ${error instanceof Error ? error.stack : error}`)
    }
  }
  return results
}
