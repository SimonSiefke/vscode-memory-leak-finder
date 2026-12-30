import { expect, test } from '@jest/globals'
import * as GetMeasure from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

test('getMeasure resolves event listeners with full stack traces public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'event-listeners-with-full-stack-traces',
    ),
  ).toBe(Measures.MeasureEventListenersWithFullStackTraces)
})

test('getMeasure resolves tracked allocations from start public measure id', () => {
  const measure = {
    id: 'trackedAllocationsFromStart',
  }
  const MemoryLeakFinder = {
    Measures: {
      MeasureTrackedAllocationsFromStart: measure,
    },
  }

  expect(GetMeasure.getMeasure(MemoryLeakFinder, 'tracked-allocations-from-start')).toBe(measure)
})

test('getMeasure resolves tracked allocations with stack traces public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'tracked-allocations-with-stack-traces',
    ),
  ).toBe(Measures.MeasureTrackedAllocationsWithStackTraces)
})

test('getMeasure resolves symbols with stack traces public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'symbols-with-stack-traces',
    ),
  ).toBe(Measures.MeasureSymbolsWithStackTraces)
})

test('getMeasure resolves ipc messages from start public measure id', () => {
  const measure = {
    id: 'ipcMessagesFromStart',
  }
  const MemoryLeakFinder = {
    Measures: {
      MeasureIpcMessagesFromStart: measure,
    },
  }

  expect(GetMeasure.getMeasure(MemoryLeakFinder, 'ipc-messages-from-start')).toBe(measure)
})

test('getMeasure resolves tracked allocation timeline public measure id', () => {
  const measure = {
    id: 'trackedAllocationTimeline',
  }
  const MemoryLeakFinder = {
    Measures: {
      MeasureTrackedAllocationTimeline: measure,
    },
  }

  expect(GetMeasure.getMeasure(MemoryLeakFinder, 'tracked-allocation-timeline')).toBe(measure)
})

test('getMeasure resolves tracked allocation leaks public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'tracked-allocation-leaks',
    ),
  ).toBe(Measures.MeasureTrackedAllocationLeaks)
})

test('getMeasure resolves tracked allocation performance public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'tracked-allocation-performance',
    ),
  ).toBe(Measures.MeasureTrackedAllocationPerformance)
})

test('getMeasure resolves tracked timeouts public measure id', () => {
  const measure = {
    id: 'trackedTimeouts',
  }
  const MemoryLeakFinder = {
    Measures: {
      MeasureTrackedTimeouts: measure,
    },
  }

  expect(GetMeasure.getMeasure(MemoryLeakFinder, 'tracked-timeouts')).toBe(measure)
})

test('getMeasure resolves compiled code size public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'compiled-code-size',
    ),
  ).toBe(Measures.MeasureCompiledCodeSize)
})

test('getMeasure resolves concatenated error string count public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'concatenated-error-string-count',
    ),
  ).toBe(Measures.MeasureConcatenatedErrorStringCount)
})

test('getMeasure resolves concatenated strings public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'concatenated-strings',
    ),
  ).toBe(Measures.MeasureConcatenatedStrings)
})

test('getMeasure resolves duplicated strings public measure id', () => {
  expect(
    GetMeasure.getMeasure(
      {
        Measures,
      },
      'duplicated-strings',
    ),
  ).toBe(Measures.MeasureDuplicatedStrings)
})

test('getMeasure resolves retained substrings public measure id', () => {
  expect(GetMeasure.getMeasure({ Measures }, 'retained-substrings')).toBe(Measures.MeasureRetainedSubstrings)
})

test.each(['trackedAllocationBytes', 'tracked-allocation-bytes'])('getMeasure resolves %s', (id) => {
  expect(GetMeasure.getMeasure({ Measures }, id)).toBe(Measures.MeasureTrackedAllocationBytes)
})

test('getMeasure resolves dom node count public measure id', () => {
  expect(GetMeasure.getMeasure({ Measures }, 'dom-node-count')).toBe(Measures.MeasureDomNodeCount)
})

test('getMeasure resolves detached dom node count public measure id', () => {
  expect(GetMeasure.getMeasure({ Measures }, 'detached-dom-node-count')).toBe(Measures.MeasureDetachedDomNodeCount)
})

test('measure ids are unique', () => {
  const seen = new Map<string, string>()
  const duplicates: string[] = []
  for (const [exportName, measure] of Object.entries(Measures)) {
    const { id } = measure as { id: string }
    const existing = seen.get(id)
    if (existing) {
      duplicates.push(`${id}: ${existing}, ${exportName}`)
    } else {
      seen.set(id, exportName)
    }
  }
  expect(duplicates).toEqual([])
})

test.each([
  ['real-object-count', 'MeasureRealObjectCount'],
  ['object-count', 'MeasureObjectCount'],
  ['url-count', 'MeasureUrlCount'],
  ['canvas-count', 'MeasureCanvasCount'],
] as const)('getMeasure resolves %s to %s', (id, exportName) => {
  expect(GetMeasure.getMeasure({ Measures }, id)).toBe(Measures[exportName])
})

test('getMeasure resolves tracked everything public measure id', () => {
  const measure = {
    id: 'trackedEverything',
  }
  const MemoryLeakFinder = {
    Measures: {
      MeasureTrackedEverything: measure,
    },
  }
  expect(GetMeasure.getMeasure(MemoryLeakFinder, 'tracked-everything')).toBe(measure)
  expect(GetMeasure.getMeasure(MemoryLeakFinder, 'trackedEverything')).toBe(measure)
})
