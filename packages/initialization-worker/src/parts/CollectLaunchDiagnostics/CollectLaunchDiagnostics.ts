import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

export interface DiagnosticsRpc {
  invoke(method: string, params?: unknown): Promise<unknown>
  once(event: string): Promise<unknown>
}

export type RunCommand = (file: string, args: readonly string[]) => Promise<string>

interface CollectLaunchDiagnosticsOptions {
  readonly pid: number
  readonly platform: NodeJS.Platform
  readonly rpc: DiagnosticsRpc | undefined
  readonly runCommand?: RunCommand
  readonly timeoutMs?: number
}

const maxCallFrames = 20
const maxSampleLines = 200

const runCommandDefault: RunCommand = async (file, args) => {
  const { stdout } = await promisify(execFile)(file, [...args], { maxBuffer: 16 * 1024 * 1024, timeout: 30_000 })
  return stdout
}

const getErrorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T | undefined> => {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), timeoutMs)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

const getProperty = (value: unknown, key: string): unknown => {
  if (typeof value !== 'object' || value === null || !(key in value)) {
    return undefined
  }
  return (value as Record<string, unknown>)[key]
}

const formatCallFrame = (callFrame: unknown): string => {
  const functionName = getProperty(callFrame, 'functionName')
  const url = getProperty(callFrame, 'url')
  const location = getProperty(callFrame, 'location')
  const lineNumber = getProperty(location, 'lineNumber')
  const columnNumber = getProperty(location, 'columnNumber')
  const name = typeof functionName === 'string' && functionName ? functionName : '<anonymous>'
  const file = typeof url === 'string' && url ? url : '<unknown>'
  const line = typeof lineNumber === 'number' ? lineNumber + 1 : '?'
  const column = typeof columnNumber === 'number' ? columnNumber + 1 : '?'
  return `    at ${name} (${file}:${line}:${column})`
}

export const formatPausedEvent = (pausedEvent: unknown): string => {
  const callFrames = getProperty(getProperty(pausedEvent, 'params'), 'callFrames')
  if (!Array.isArray(callFrames) || callFrames.length === 0) {
    return '    <no call frames>'
  }
  return callFrames.slice(0, maxCallFrames).map(formatCallFrame).join('\n')
}

// Pauses the main process through its inspector connection and returns the JavaScript stack.
// A process that is busy outside JavaScript (native code, a blocking system call) does not pause.
export const getMainProcessStack = async (rpc: DiagnosticsRpc, timeoutMs: number): Promise<string> => {
  try {
    const paused = rpc.once('Debugger.paused')
    paused.catch(() => {})
    await withTimeout(rpc.invoke('Debugger.pause'), timeoutMs)
    const pausedEvent = await withTimeout(paused, timeoutMs)
    if (pausedEvent === undefined) {
      return `    main process did not pause within ${timeoutMs}ms (busy outside JavaScript?)`
    }
    return formatPausedEvent(pausedEvent)
  } catch (error) {
    return `    failed to pause main process: ${getErrorMessage(error)}`
  } finally {
    await withTimeout(
      rpc.invoke('Debugger.resume').catch(() => {}),
      timeoutMs,
    )
  }
}

// macOS ships `sample`, which records native stacks of a running process without stopping it.
export const getNativeSample = async (pid: number, platform: NodeJS.Platform, runCommand: RunCommand): Promise<string | undefined> => {
  if (platform !== 'darwin') {
    return undefined
  }
  try {
    const output = await runCommand('sample', [String(pid), '1'])
    return output.split('\n').slice(0, maxSampleLines).join('\n')
  } catch (error) {
    return `failed to sample PID ${pid}: ${getErrorMessage(error)}`
  }
}

export const collectLaunchDiagnostics = async ({
  pid,
  platform,
  rpc,
  runCommand = runCommandDefault,
  timeoutMs = 5000,
}: CollectLaunchDiagnosticsOptions): Promise<string> => {
  const sections: string[] = []
  if (rpc) {
    sections.push(`main process JavaScript stack:\n${await getMainProcessStack(rpc, timeoutMs)}`)
  }
  const sample = await getNativeSample(pid, platform, runCommand)
  if (sample !== undefined) {
    sections.push(`native sample of PID ${pid}:\n${sample}`)
  }
  return sections.join('\n')
}
