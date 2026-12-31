const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null
}

const getDifferences = (after: unknown, before: unknown): readonly number[] => {
  if (typeof after === 'number' && typeof before === 'number') {
    return [after - before]
  }
  if (isRecord(after) && isRecord(before)) {
    return Object.keys(after).flatMap((key) => getDifferences(after[key], before[key]))
  }
  return []
}

const getGrowth = (value: unknown): readonly number[] => {
  if (!isRecord(value)) {
    return []
  }
  if (typeof value.delta === 'number') {
    return [value.delta]
  }
  if ('oldCount' in value) {
    return getDifferences(value.count, value.oldCount)
  }
  return Array.isArray(value.after) ? [] : getDifferences(value.after, value.before)
}

/**
 * Whether a total, or at least one row of a list, grew by at least the number of runs. A real leak usually leaves
 * something behind in every run, while caches and lazy initialization grow only a few times. Returns undefined when
 * the result doesn't contain numbers that can be compared.
 */
export const hasGrowthPerRun = (result: unknown, runs: number): boolean | undefined => {
  const growth = Array.isArray(result) ? result.flatMap(getGrowth) : getGrowth(result)
  return growth.length === 0 ? undefined : growth.some((value) => value >= runs)
}
