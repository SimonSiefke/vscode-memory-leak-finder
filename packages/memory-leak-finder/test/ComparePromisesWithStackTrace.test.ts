import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { test, expect } from '@jest/globals'
import * as ComparePromisesWithStackTrace from '../src/parts/ComparePromisesWithStackTrace/ComparePromisesWithStackTrace.ts'
import { getResolvedSourceMapCachePath } from '../src/parts/GetResolvedSourceMapCachePath/GetResolvedSourceMapCachePath.ts'
import { hash } from '../src/parts/Hash/Hash.ts'
import { writeJson } from '../src/parts/JsonFile/JsonFile.ts'

test('comparePromisesWithStackTrace - basic delta calculation', async () => {
  const before = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1\nat test.js:2:2',
    },
  ]
  const after = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1\nat test.js:2:2',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1\nat test.js:2:2',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1\nat test.js:2:2',
    },
  ]
  const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace(before, after)
  expect(result).toEqual([
    {
      count: 3,
      delta: 2,
      properties: [{ name: 'status', value: 'pending' }],
      stackTrace: ['at test.js:1:1', 'at test.js:2:2'],
    },
  ])
})

test('comparePromisesWithStackTrace - different promises', async () => {
  const before = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
  ]
  const after = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'resolved' }],
      },
      stackTrace: 'at test.js:2:2',
    },
  ]
  const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace(before, after)
  expect(result).toEqual([
    {
      count: 1,
      delta: 1,
      properties: [{ name: 'status', value: 'resolved' }],
      stackTrace: ['at test.js:2:2'],
    },
  ])
})

test('comparePromisesWithStackTrace - no new promises', async () => {
  const before = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
  ]
  const after = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
  ]
  const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace(before, after)
  expect(result).toEqual([])
})

test('comparePromisesWithStackTrace - fewer promises', async () => {
  const before = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
  ]
  const after = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
  ]
  const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace(before, after)
  expect(result).toEqual([])
})

test('comparePromisesWithStackTrace - multiple promise types sorted by delta', async () => {
  const before = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'resolved' }],
      },
      stackTrace: 'at test.js:2:2',
    },
  ]
  const after = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'resolved' }],
      },
      stackTrace: 'at test.js:2:2',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'resolved' }],
      },
      stackTrace: 'at test.js:2:2',
    },
  ]
  const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace(before, after)
  expect(result).toEqual([
    {
      count: 3,
      delta: 2,
      properties: [{ name: 'status', value: 'pending' }],
      stackTrace: ['at test.js:1:1'],
    },
    {
      count: 2,
      delta: 1,
      properties: [{ name: 'status', value: 'resolved' }],
      stackTrace: ['at test.js:2:2'],
    },
  ])
})

test('comparePromisesWithStackTrace - stackTrace as array', async () => {
  const before: any[] = []
  const after = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: ['at test.js:1:1', 'at test.js:2:2'],
    },
  ]
  const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace(before, after)
  expect(result).toEqual([
    {
      count: 1,
      delta: 1,
      properties: [{ name: 'status', value: 'pending' }],
      stackTrace: ['at test.js:1:1', 'at test.js:2:2'],
    },
  ])
})

test('comparePromisesWithStackTrace - with result and scriptMap', async () => {
  const before = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
  ]
  const after = {
    result: [
      {
        preview: {
          properties: [{ name: 'status', value: 'pending' }],
        },
        stackTrace: 'at test.js:1:1',
      },
      {
        preview: {
          properties: [{ name: 'status', value: 'pending' }],
        },
        stackTrace: 'at test.js:1:1',
      },
    ],
    scriptMap: {},
  }
  const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace(before, after)
  expect(result).toEqual([
    {
      count: 2,
      delta: 1,
      originalStack: [],
      properties: [{ name: 'status', value: 'pending' }],
      sourcesHash: null,
      stackTrace: ['at test.js:1:1'],
    },
  ])
})

test('comparePromisesWithStackTrace - filter by context.runs', async () => {
  const before = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
  ]
  const after = [
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'pending' }],
      },
      stackTrace: 'at test.js:1:1',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'resolved' }],
      },
      stackTrace: 'at test.js:2:2',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'resolved' }],
      },
      stackTrace: 'at test.js:2:2',
    },
    {
      preview: {
        properties: [{ name: 'status', value: 'resolved' }],
      },
      stackTrace: 'at test.js:2:2',
    },
  ]
  const context = { runs: 3 }
  const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace(before, after, context)
  expect(result).toEqual([
    {
      count: 3,
      delta: 3,
      properties: [{ name: 'status', value: 'resolved' }],
      stackTrace: ['at test.js:2:2'],
    },
  ])
})

test('retains the official build commit for each resolved VS Code frame', async () => {
  const stable = '661626d0e72f97806550790a98fb87116c9db825'
  const insiders = 'd9cccddf6b34357c58b5bbfb60ea03d4c4d1df65'
  const id = randomUUID()
  const stableMap = `https://main.vscode-cdn.net/sourcemaps/${stable}/core/vs/stable.js.map?${id}`
  const insidersMap = `https://ticino.blob.core.windows.net/sourcemaps/${insiders}/core/vs/insiders.js.map`
  const otherMap = `https://example.com/sourcemaps/${stable}/core/vs/other.js.map`
  const cachePath = getResolvedSourceMapCachePath(
    hash({ [otherMap]: [0, 0], [stableMap]: [1, 0, 0, 0], [insidersMap]: [0, 0], classNames: false }),
  )
  const source = 'src/vs/base/common/event.ts'
  await writeJson(cachePath, {
    [otherMap]: [{ source: 'src/other.ts', line: 5, column: 0 }],
    [stableMap]: [null, { source, line: 10, column: 0, sourcesHash: 'cache-key' }],
    [insidersMap]: [{ source, line: 12, column: 0 }],
  })
  try {
    const result = await ComparePromisesWithStackTrace.comparePromisesWithStackTrace([], {
      result: [
        {
          preview: { properties: [] },
          stackTrace: [
            'at first (file:///stable.js:1:0)',
            'at unresolved (file:///stable.js:2:0)',
            'at other (file:///other.js:1:0)',
            'at last (file:///insiders.js:1:0)',
          ],
        },
      ],
      scriptMap: {
        1: { url: 'file:///stable.js', sourceMapUrl: stableMap },
        2: { url: 'file:///other.js', sourceMapUrl: otherMap },
        3: { url: 'file:///insiders.js', sourceMapUrl: insidersMap },
      },
    })
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      originalStack: [`${source}:10:0`, 'src/other.ts:5:0', `${source}:12:0`],
      originalStackCommits: [stable, null, insiders],
      sourcesHash: 'cache-key',
    })
  } finally {
    await rm(cachePath, { force: true })
  }
})
