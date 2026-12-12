import type { Dynamic } from '../Types/Types.ts'
import * as Assert from '../Assert/Assert.ts'
import * as GetEventListenerOriginalSourcesCached from '../GetEventListenerOriginalSourcesCached/GetEventListenerOriginalSourcesCached.ts'
import * as GetEventListenersQuery from '../GetEventListenersQuery/GetEventListenersQuery.ts'
import * as Hash from '../Hash/Hash.ts'
const hashPromise = (item: Dynamic) => {
  const { preview, stackTrace } = item
  const { properties } = preview
  return Hash.hash({
    properties,
    stackTrace,
  })
}
const getAdded = (before: Dynamic, after: Dynamic) => {
  const beforeMap = Object.create(null)
  for (const item of before) {
    const hash = hashPromise(item)
    beforeMap[hash] ||= 0
    beforeMap[hash]++
  }
  const beforeCounts: Record<string, number> = Object.create(null)
  for (const hash in beforeMap) {
    beforeCounts[hash] = beforeMap[hash]
  }
  const afterCounts: Record<string, number> = Object.create(null)
  const leaked: Dynamic[] = []
  for (const item of after) {
    const hash = hashPromise(item)
    afterCounts[hash] ||= 0
    afterCounts[hash]++
    if (beforeMap[hash]) {
      beforeMap[hash]--
    } else {
      leaked.push(item)
    }
  }
  return { afterCounts, beforeCounts, leaked }
}
const deduplicate = (leaked: Dynamic, beforeCounts: Record<string, number>, afterCounts: Record<string, number>) => {
  const map = Object.create(null)
  for (const item of leaked) {
    const hash = hashPromise(item)
    if (!map[hash]) {
      map[hash] = item
    }
  }
  const deduplicated: Dynamic[] = []
  for (const [key, value] of Object.entries(map)) {
    const beforeCount = beforeCounts[key] || 0
    const afterCount = afterCounts[key] || 0
    const delta = afterCount - beforeCount
    deduplicated.push({
      ...(value as Dynamic),
      count: afterCount,
      delta,
    })
  }
  return deduplicated
}
const cleanItem = (item: Dynamic) => {
  const { count, delta, preview, stackTrace } = item
  const { properties } = preview
  return {
    count,
    delta,
    properties,
    stackTrace: typeof stackTrace === 'string' ? stackTrace.split('\n') : stackTrace,
  }
}
const clean = (items: Dynamic) => {
  return items.map(cleanItem)
}
const vscodeSourceMap =
  /^https:\/\/(?:main\.vscode-cdn\.net|ticino\.blob\.core\.windows\.net)\/sourcemaps\/([a-f0-9]{40})\/(?:core|extensions)\//

const getSourceMapCommits = (queries: readonly Dynamic[]): ReadonlyMap<number, string> => {
  const commits = new Map<number, string>()
  for (const query of queries) {
    const sourceMapUrl = query.sourceMaps[0]
    const commit = typeof sourceMapUrl === 'string' && vscodeSourceMap.exec(sourceMapUrl)?.[1]
    if (commit) {
      commits.set(query.originalIndex, commit)
    }
  }
  return commits
}

const mergeOriginal = (items: Dynamic, cleanInstances: Dynamic, commits: ReadonlyMap<number, string>) => {
  const reverseMap = Object.create(null)
  for (const instance of cleanInstances) {
    reverseMap[instance.originalIndex] = instance
  }
  const merged: Dynamic[] = []
  let originalIndex = 0
  for (const item of items) {
    originalIndex++
    const originalStack: Dynamic[] = []
    const originalStackCommits: (string | null)[] = []
    let sourcesHash: string | null | undefined = null
    for (let i = 0; i < item.stackTrace.length; i++) {
      originalIndex++
      const instance = reverseMap[originalIndex]
      if (instance && instance.originalStack) {
        const isFirstOriginalFrame = originalStack.length === 0
        originalStack.push(instance.originalStack[0])
        originalStackCommits.push(commits.get(originalIndex) ?? null)
        if (isFirstOriginalFrame && instance.sourcesHash) {
          sourcesHash = instance.sourcesHash
        }
      }
    }
    merged.push({
      ...item,
      originalStack,
      ...(originalStackCommits.some(Boolean) && { originalStackCommits }),
      sourcesHash,
    })
  }
  return merged
}
const compareItem = (a: Dynamic, b: Dynamic) => {
  return b.count - a.count
}
const sortItems = (items: Dynamic) => {
  return items.toSorted(compareItem)
}
export const comparePromisesWithStackTrace = async (before: Dynamic, after: Dynamic, context: Dynamic = {}) => {
  Assert.array(before)
  let afterResult = after
  let scriptMap = null
  if (after && typeof after === 'object' && 'result' in after && 'scriptMap' in after) {
    afterResult = after.result
    scriptMap = after.scriptMap
  }
  Assert.array(afterResult)
  const { afterCounts, beforeCounts, leaked } = getAdded(before, afterResult)
  const deduplicated = deduplicate(leaked, beforeCounts, afterCounts)
  const sorted = sortItems(deduplicated)
  const cleanLeaked = clean(sorted)
  let filtered = cleanLeaked
  if (context && typeof context === 'object' && 'runs' in context && typeof context.runs === 'number') {
    const { runs } = context
    filtered = cleanLeaked.filter((item: Dynamic) => item.delta >= runs)
  }
  if (scriptMap) {
    const stackTraces = filtered.map((item: Dynamic) => item.stackTrace)
    const fullQuery = GetEventListenersQuery.getEventListenerQuery(stackTraces, scriptMap)
    const cleanInstances = await GetEventListenerOriginalSourcesCached.getEventListenerOriginalSourcesCached(fullQuery, false)
    const sortedWithOriginal = mergeOriginal(filtered, cleanInstances, getSourceMapCommits(fullQuery))
    return sortedWithOriginal
  }
  return filtered
}
