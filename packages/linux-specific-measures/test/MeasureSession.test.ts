import { expect, test } from '@jest/globals'
import * as MeasureSession from '../src/parts/MeasureSession/MeasureSession.ts'

test('a session runs create, start, stop and release against a real process', async () => {
  if (process.platform !== 'linux') {
    return
  }
  MeasureSession.create('session-1', 'LinuxProcessMemory', { pid: process.pid })
  const before = await MeasureSession.start('session-1')
  const after = await MeasureSession.stop('session-1')
  expect(await MeasureSession.releaseResources('session-1')).toBe(null)
  const { isLeak, result, summary } = await MeasureSession.compare('LinuxProcessMemory', before, after, null)
  expect(result.rows.some((row: { pid: number }) => row.pid === process.pid)).toBe(true)
  expect(typeof isLeak).toBe('boolean')
  expect(summary).toContain('Linux process-tree PSS growth')
})

test('releasing twice or releasing an unknown session is a no-op', async () => {
  MeasureSession.create('session-2', 'LinuxProcessIo', { pid: process.pid })
  expect(await MeasureSession.releaseResources('session-2')).toBe(null)
  expect(await MeasureSession.releaseResources('session-2')).toBe(null)
  expect(() => MeasureSession.stop('session-2')).toThrow('session not found')
})

test('duplicate sessions and unknown measures are rejected', () => {
  MeasureSession.create('session-3', 'LinuxProcessIo', { pid: process.pid })
  expect(() => MeasureSession.create('session-3', 'LinuxProcessIo', { pid: process.pid })).toThrow('already exists')
  expect(() => MeasureSession.create('session-4', 'Nope', {})).toThrow('Unknown linux specific measure: Nope')
  expect(() => MeasureSession.create('session-5', 'toString', {})).toThrow('Unknown linux specific measure')
})

test('compare state from release is passed back into compare', async () => {
  const report = { capturedAt: '', raw: '', rows: [] }
  const { result, isLeak, summary } = await MeasureSession.compare('LinuxAllocationStacks', report, report, {
    scope: 'userspace PID 1',
    stderr: 'warn',
  })
  expect(result).toMatchObject({ scope: 'userspace PID 1', stderr: 'warn' })
  expect(isLeak).toBe(false)
  expect(summary).toContain('userspace PID 1')
})
