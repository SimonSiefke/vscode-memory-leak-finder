import { spawn } from 'node:child_process'
import type { Duplex } from 'node:stream'
import { join } from 'node:path'
import { stopChild } from './launch.ts'
import type { ScenarioRef } from './types.ts'

const hostPath = join(import.meta.dirname, 'hostBun.ts')

interface Request {
  resolve(value: any): void
  reject(error: Error): void
}

export const launchBun = async (
  bunPath: string,
  refs: readonly ScenarioRef[],
  cwd: string,
  bunArgs: readonly string[],
  packagesPath?: string,
) => {
  const env = { ...process.env }
  delete env.NODE_OPTIONS
  delete env.BUN_OPTIONS
  const child = spawn(bunPath, [...bunArgs, hostPath, JSON.stringify(refs), ...(packagesPath ? [packagesPath] : [])], {
    cwd,
    env,
    stdio: ['ignore', 'ignore', 'pipe', 'pipe'],
  })
  let logs = ''
  child.stderr!.on('data', (chunk: Buffer) => {
    logs = (logs + chunk.toString()).slice(-8000)
  })
  const socket = child.stdio[3] as Duplex
  const requests = new Map<number, Request>()
  let nextId = 1
  let buffered = ''
  const rejectAll = () => {
    for (const { reject } of requests.values()) reject(new Error(`Bun closed the connection.\n${logs}`))
    requests.clear()
  }
  socket.setEncoding('utf8')
  socket.on('error', rejectAll)
  socket.on('close', rejectAll)
  socket.on('data', (chunk: string) => {
    buffered += chunk
    const lines = buffered.split('\n')
    buffered = lines.pop()!
    for (const line of lines) {
      const { error, id, value } = JSON.parse(line)
      const request = requests.get(id)
      requests.delete(id)
      if (error) request?.reject(new Error(error))
      else request?.resolve(value)
    }
  })
  const evaluate = (expression: string): Promise<any> =>
    new Promise((resolve, reject) => {
      if (socket.destroyed) return reject(new Error(`Bun closed the connection.\n${logs}`))
      const id = nextId++
      requests.set(id, { resolve, reject })
      socket.write(JSON.stringify({ expression, id }) + '\n')
    })
  try {
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', reject)
    })
  } catch (error) {
    await stopChild(child)
    throw error
  }
  return { child, evaluate, getLogs: () => logs, dispose: () => socket.destroy() }
}
