import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createConnection } from '../../memory-leak-finder/src/parts/DebuggerCreateIpcConnection/DebuggerCreateIpcConnection.ts'
import type { ScenarioRef } from './types.ts'

const hostPath = join(import.meta.dirname, 'host.ts')

export const getNodeArgs = (refs: readonly ScenarioRef[], nodeArgs: readonly string[] = [], packagesPath?: string): readonly string[] => [
  '--inspect=127.0.0.1:0',
  '--no-warnings',
  ...nodeArgs,
  hostPath,
  JSON.stringify(refs),
  ...(packagesPath ? [packagesPath] : []),
]

export const stopChild = async (child: ChildProcess): Promise<void> => {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return
  const exited = once(child, 'exit')
  child.kill('SIGKILL')
  await exited
}

// Connects to the inspector and waits for the scenario host.
export const connect = async (child: ChildProcess, endpoint: string, getLogs: () => string) => {
  const rpc = await createConnection(endpoint, { connectionTimeoutMs: 10_000, requestTimeoutMs: 120_000, webSocketCompression: false })
  const evaluate = async (expression: string): Promise<any> => {
    const response = await rpc.invoke('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (response.error || response.result?.exceptionDetails) {
      const details = response.result?.exceptionDetails
      throw new Error(details?.exception?.description ?? details?.text ?? JSON.stringify(response))
    }
    return response.result.result.value
  }
  const deadline = Date.now() + 30_000
  while (!(await evaluate('Boolean(globalThis.nodeE2E)'))) {
    if (Date.now() > deadline) throw new Error(`The scenario host did not start.\n${getLogs()}`)
    await delay(50)
  }
  return { child, rpc, evaluate, getLogs }
}

export const launch = async (
  nodePath: string,
  refs: readonly ScenarioRef[],
  cwd: string,
  nodeArgs: readonly string[],
  packagesPath?: string,
) => {
  const env = { ...process.env }
  delete env.NODE_OPTIONS
  const child = spawn(nodePath, getNodeArgs(refs, nodeArgs, packagesPath), { cwd, env, stdio: ['ignore', 'ignore', 'pipe'] })
  let logs = ''
  try {
    const endpoint = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for the Node.js inspector.\n${logs}`)), 30_000)
      child.once('error', reject)
      child.once('exit', () => reject(new Error(`Node.js exited before the inspector was ready.\n${logs}`)))
      child.stderr.on('data', (chunk: Buffer) => {
        logs = (logs + chunk.toString()).slice(-8000)
        const match = /Debugger listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/.exec(logs)
        if (match) {
          clearTimeout(timer)
          resolve(match[1])
        }
      })
    })
    return await connect(child, endpoint, () => logs)
  } catch (error) {
    await stopChild(child)
    throw error
  }
}
