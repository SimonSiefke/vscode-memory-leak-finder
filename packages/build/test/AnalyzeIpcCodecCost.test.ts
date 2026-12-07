import { expect, test } from '@jest/globals'
import {
  analyzeProfile,
  classifyFrame,
  getSampleDurationsUs,
  getStats,
  parseProfileFileName,
  summarize,
  type CpuProfile,
} from '../src/analyzeIpcCodecCost.ts'

const ipc = 'file:///repo/out/vs/base/parts/ipc/common/ipc.js'
const rpc = 'file:///repo/out/vs/workbench/services/extensions/common/rpcProtocol.js'
const mp = 'file:///repo/out/vs/base/parts/ipc/node/ipc.mp.js'
const other = 'file:///repo/out/vs/workbench/other.js'

const frame = (functionName: string, url: string) => ({ functionName, url, lineNumber: 0, columnNumber: 0, scriptId: '1' })

/**
 * Tree:
 * 1 (root)
 * ├─ 2 other.handle
 * │  └─ 3 ipc.serialize
 * │     └─ 4 ipc.serialize (recursive)
 * │        └─ 5 JSON.stringify (native)
 * ├─ 6 ipc.deserialize
 * ├─ 7 rpc.serializeRequest
 * │  └─ 8 rpc.stringify
 * ├─ 9 rpc.deserializeReplyOKJSON
 * ├─ 10 mp.send
 * └─ 11 (idle)
 */
const profile: CpuProfile = {
  endTime: 1100,
  nodes: [
    { callFrame: frame('(root)', ''), children: [2, 6, 7, 9, 10, 11], id: 1 },
    { callFrame: frame('handle', other), children: [3], id: 2 },
    { callFrame: frame('serialize', ipc), children: [4], id: 3 },
    { callFrame: frame('serialize', ipc), children: [5], id: 4 },
    { callFrame: frame('stringify', ''), id: 5 },
    { callFrame: frame('deserialize', ipc), id: 6 },
    { callFrame: frame('serializeRequest', rpc), children: [8], id: 7 },
    { callFrame: frame('stringify', rpc), id: 8 },
    { callFrame: frame('deserializeReplyOKJSON', rpc), id: 9 },
    { callFrame: frame('send', mp), id: 10 },
    { callFrame: frame('(idle)', ''), id: 11 },
  ],
  // each sample lasts 100us
  samples: [2, 3, 4, 5, 6, 8, 9, 10, 11, 11],
  startTime: 0,
  timeDeltas: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
}

test('classifyFrame recognizes codec and transport frames', () => {
  expect(classifyFrame(frame('serialize', ipc))).toBe('channel.serialize')
  expect(classifyFrame(frame('deserialize', ipc))).toBe('channel.deserialize')
  expect(classifyFrame(frame('onPromise', ipc))).toBeUndefined()
  expect(classifyFrame(frame('transformStructuredCloneData', ipc))).toBe('channel.serialize')
  expect(classifyFrame(frame('deserializeStructuredCloneMessage', ipc))).toBe('channel.deserialize')
  expect(classifyFrame(frame('encodeStructuredCloneBody', ipc))).toBe('channel.serialize')
  expect(classifyFrame(frame('decodeStructuredCloneBody', ipc))).toBe('channel.deserialize')
  expect(classifyFrame(frame('_serializeReplyOKJSON', rpc))).toBe('rpc.serialize')
  expect(classifyFrame(frame('parseJsonAndRestoreBufferRefs', rpc))).toBe('rpc.deserialize')
  expect(classifyFrame(frame('_receiveOneMessage', rpc))).toBeUndefined()
  expect(classifyFrame(frame('send', mp))).toBe('transport.send')
  expect(classifyFrame(frame('serialize', other))).toBeUndefined()
})

test('analyzeProfile attributes each sample once to its outermost codec frame', () => {
  const cost = analyzeProfile('main', profile)

  // samples 3, 4, 5 are all inside the outer serialize
  expect(cost.buckets['channel.serialize']).toEqual({ ms: 0.3, samples: 3 })
  expect(cost.buckets['channel.deserialize']).toEqual({ ms: 0.1, samples: 1 })
  expect(cost.buckets['rpc.serialize']).toEqual({ ms: 0.1, samples: 1 })
  expect(cost.buckets['rpc.deserialize']).toEqual({ ms: 0.1, samples: 1 })
  expect(cost.buckets['transport.send']).toEqual({ ms: 0.1, samples: 1 })
  // transport is context, not codec
  expect(cost.codecMs).toBe(0.6)
  expect(cost.totalMs).toBe(1)
  expect(cost.idleMs).toBe(0.2)
  expect(cost.busyMs).toBe(0.8)
  expect(cost.topCodecFrames[0]).toEqual({ frame: 'serialize ipc.js', ms: 0.2 })
})

test('summarize aggregates per process and across processes per run', () => {
  const a = analyzeProfile('main', profile)
  const b = analyzeProfile('renderer', profile)
  const summary = summarize(
    new Map([
      ['r1', [a, b]],
      ['r2', [a]],
    ]),
  )

  expect(summary.runs).toBe(2)
  expect(summary.processes.map((p) => p.process)).toEqual(['main', 'renderer'])
  expect(summary.processes[0].codecMs.median).toBe(0.6)
  expect(summary.processes[0].codecShareOfBusy.median).toBe(75)
  expect(summary.allProcessesCodecMs.max).toBe(1.2)
  expect(summary.allProcessesCodecMs.min).toBe(0.6)
})

test('parseProfileFileName and getStats', () => {
  expect(parseProfileFileName('baseline-01.extHost.cpuprofile')).toEqual({ process: 'extHost', run: 'baseline-01' })
  expect(parseProfileFileName('summary.json')).toBeUndefined()
  expect(getStats([3, 1, 2, 4])).toMatchObject({ max: 4, mean: 2.5, median: 2.5, min: 1, n: 4 })
})

test('getSampleDurationsUs does not add a clock backstep to the next interval', () => {
  const durations = getSampleDurationsUs({ endTime: 400, nodes: [], samples: [1, 1, 1, 1], startTime: 0, timeDeltas: [100, 100, -50, 150] })

  // timestamps 100, 200, 150 -> 200, 300; end 400
  expect(durations).toEqual([100, 0, 100, 100])
})

test('compareSamples reports change of medians with a bootstrap interval', async () => {
  const { compareSamples } = await import('../src/compareIpcCodecCost.ts')
  const result = compareSamples([100, 102, 98, 101, 99], [90, 92, 88, 91, 89], 2000)

  expect(result.baselineMedian).toBe(100)
  expect(result.candidateMedian).toBe(90)
  expect(result.change).toBeCloseTo(-0.1)
  expect(result.low).toBeLessThan(result.change + 1e-9)
  expect(result.high).toBeLessThan(0)
})
