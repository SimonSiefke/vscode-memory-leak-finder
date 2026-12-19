import { resolve } from 'node:path'
import { expect, test } from '@jest/globals'
import { analyzeProfile, createReport, median, parseOptions, type CpuProfile, type RunResult } from '../src/compareStartupPerformance.ts'

test('parseOptions reads labeled commits and builds and uses defaults', () => {
  const options = parseOptions([
    '--commit',
    'main=abc',
    '--build',
    'local=/tmp/VSCode-linux-x64',
    '--bundle-worktree',
    '/tmp/vscode',
    '--base-package',
    '/tmp/base',
  ])
  expect(options.builds).toEqual([
    { label: 'main', commit: 'abc' },
    { label: 'local', packagePath: resolve('/tmp/VSCode-linux-x64') },
  ])
  expect(options.baseline).toBe('main')
  expect(options.samples).toBe(10)
  expect(options.cachedData).toBe(false)
  expect(options.folder).toBe('')
  expect(options.output).toBe(resolve('.vscode-startup-comparison'))
  expect(options.buildsDir).toBe(resolve('.vscode-startup-comparison', 'builds'))
})

test('parseOptions keeps builds where --builds-dir says', () => {
  const options = parseOptions([
    '--build',
    'a=/tmp/a',
    '--output',
    '/tmp/out',
    '--builds-dir',
    '/tmp/builds',
    '--folder',
    '/tmp/folder',
    '--cached-data',
  ])
  expect(options.buildsDir).toBe(resolve('/tmp/builds'))
  expect(options.folder).toBe(resolve('/tmp/folder'))
  expect(options.cachedData).toBe(true)
})

test('parseOptions rejects invalid arguments', () => {
  expect(() => parseOptions([])).toThrow('Pass at least one')
  expect(() => parseOptions(['--build', 'a=/tmp/a', '--build', 'a=/tmp/b'])).toThrow('unique')
  expect(() => parseOptions(['--commit', 'main=abc'])).toThrow('--commit requires')
  expect(() => parseOptions(['--build', 'a=/tmp/a', '--baseline', 'b'])).toThrow('Unknown --baseline')
  expect(() => parseOptions(['--build', 'a=/tmp/a', '--samples', '0'])).toThrow('--samples')
  expect(() => parseOptions(['--build', 'nolabel'])).toThrow('label=value')
})

test('median', () => {
  expect(median([3, 1, 2])).toBe(2)
  expect(median([4, 1, 2, 3])).toBe(2.5)
  expect(median([])).toBeNaN()
})

test('analyzeProfile sums self time without idle samples and busy time up to each boundary', () => {
  const frame = (functionName: string, url = '', lineNumber = 0) => ({ functionName, url, lineNumber, columnNumber: 0 })
  const profile: CpuProfile = {
    nodes: [
      { id: 1, callFrame: frame('(root)'), children: [2, 3] },
      { id: 2, callFrame: frame('work', 'file:///out/main.js', 9) },
      { id: 3, callFrame: frame('(idle)') },
    ],
    startTime: 0,
    endTime: 4000,
    samples: [2, 2, 3, 2],
    // Each sample lasts until the next one: 1 ms each
    timeDeltas: [0, 1000, 1000, 1000],
  }
  const { selfTime, busy } = analyzeProfile(profile, { early: 1.5, all: 10 })
  expect(selfTime).toEqual({ 'work main.js:10:1': 2 })
  expect(busy).toEqual({ early: 2, all: 2 })
})

test('createReport shows medians with deltas to the baseline and lists failed launches', () => {
  const result = (label: string, run: number, value: number): RunResult => ({
    label,
    run,
    marks: {},
    metrics: { 'code/didStartWorkbench': value },
    selfTime: { [`f-${label}`]: value },
  })
  const results = [
    result('main', 1, 100),
    result('main', 2, 110),
    result('fix', 1, 90),
    result('fix', 2, 94),
    { ...result('fix', 3, 0), error: 'timeout' },
  ]
  const report = createReport({ baseline: 'main', topFunctions: 5 }, ['main', 'fix'], results)
  expect(report).toContain('| metric (median ms) | main (n=2) | fix (n=2) |')
  expect(report).toContain('| code/didStartWorkbench | 105.0 | 92.0 (-13.0) |')
  expect(report).toContain('Failed launches: fix#3 (timeout)')
})
