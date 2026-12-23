import type { GrowingFunction } from './types.ts'

type Counts = Readonly<Record<string, number>>

export const compareOpenFiles = (before: Counts, after: Counts, minCount: number): readonly GrowingFunction[] =>
  Object.entries(after)
    .map(([name, count]) => ({ name, count, delta: count - (before[name] ?? 0) }))
    .filter((row) => row.delta >= minCount)
