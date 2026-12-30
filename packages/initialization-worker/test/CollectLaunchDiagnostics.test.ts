import { expect, test } from '@jest/globals'
import {
  collectLaunchDiagnostics,
  formatPausedEvent,
  getMainProcessStack,
  getNativeSample,
} from '../src/parts/CollectLaunchDiagnostics/CollectLaunchDiagnostics.ts'
import type { DiagnosticsRpc } from '../src/parts/CollectLaunchDiagnostics/CollectLaunchDiagnostics.ts'

const pausedEvent = {
  params: {
    callFrames: [
      { functionName: 'waitForKeychain', location: { columnNumber: 4, lineNumber: 9 }, url: 'file:///app/main.js' },
      { functionName: '', location: { columnNumber: 0, lineNumber: 0 }, url: '' },
    ],
  },
}

const createRpc = (onPause: 'pause' | 'ignore'): { calls: string[]; rpc: DiagnosticsRpc } => {
  const calls: string[] = []
  let resolvePaused: (value: unknown) => void = () => {}
  const rpc: DiagnosticsRpc = {
    async invoke(method) {
      calls.push(method)
      if (method === 'Debugger.pause' && onPause === 'pause') {
        resolvePaused(pausedEvent)
      }
      return {}
    },
    once() {
      return new Promise((resolve) => {
        resolvePaused = resolve
      })
    },
  }
  return { calls, rpc }
}

test('formatPausedEvent - formats call frames like a stack trace', () => {
  expect(formatPausedEvent(pausedEvent)).toBe('    at waitForKeychain (file:///app/main.js:10:5)\n    at <anonymous> (<unknown>:1:1)')
  expect(formatPausedEvent({})).toBe('    <no call frames>')
})

test('getMainProcessStack - pauses, reads the stack and resumes', async () => {
  const { calls, rpc } = createRpc('pause')
  const stack = await getMainProcessStack(rpc, 100)
  expect(stack).toContain('at waitForKeychain (file:///app/main.js:10:5)')
  expect(calls).toEqual(['Debugger.pause', 'Debugger.resume'])
})

test('getMainProcessStack - reports a process that does not pause', async () => {
  const { calls, rpc } = createRpc('ignore')
  const stack = await getMainProcessStack(rpc, 10)
  expect(stack).toBe('    main process did not pause within 10ms (busy outside JavaScript?)')
  expect(calls).toEqual(['Debugger.pause', 'Debugger.resume'])
})

test('getMainProcessStack - reports a failing inspector connection', async () => {
  const rpc: DiagnosticsRpc = {
    invoke: async () => {
      throw new Error('connection closed')
    },
    once: () => new Promise(() => {}),
  }
  expect(await getMainProcessStack(rpc, 10)).toBe('    failed to pause main process: connection closed')
})

test('getNativeSample - samples only on macOS and truncates the output', async () => {
  const commands: string[][] = []
  const runCommand = async (file: string, args: readonly string[]): Promise<string> => {
    commands.push([file, ...args])
    return Array.from({ length: 300 }, (_, index) => `line ${index}`).join('\n')
  }
  expect(await getNativeSample(7, 'linux', runCommand)).toBeUndefined()
  const sample = await getNativeSample(7, 'darwin', runCommand)
  expect(commands).toEqual([['sample', '7', '1']])
  expect(sample?.split('\n')).toHaveLength(200)
})

test('getNativeSample - reports a failing sample command', async () => {
  const runCommand = async (): Promise<string> => {
    throw new Error('sample: no such process')
  }
  expect(await getNativeSample(7, 'darwin', runCommand)).toBe('failed to sample PID 7: sample: no such process')
})

test('collectLaunchDiagnostics - combines the JavaScript stack and the native sample', async () => {
  const { rpc } = createRpc('pause')
  const diagnostics = await collectLaunchDiagnostics({
    pid: 7,
    platform: 'darwin',
    rpc,
    runCommand: async () => 'Call graph:\n  main',
    timeoutMs: 100,
  })
  expect(diagnostics).toBe(
    'main process JavaScript stack:\n    at waitForKeychain (file:///app/main.js:10:5)\n    at <anonymous> (<unknown>:1:1)\nnative sample of PID 7:\nCall graph:\n  main',
  )
  expect(await collectLaunchDiagnostics({ pid: 7, platform: 'linux', rpc: undefined })).toBe('')
})
