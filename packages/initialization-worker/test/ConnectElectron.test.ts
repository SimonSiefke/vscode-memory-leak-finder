import { expect, test } from '@jest/globals'
import { setImmediate } from 'node:timers/promises'
import { connectElectron } from '../src/parts/ConnectElectron/ConnectElectron.ts'
import { createRpc } from '../src/parts/DebuggerCreateRpcConnection/DebuggerCreateRpcConnection.ts'

const createInspector = (mode: 'early' | 'waiting' | 'legacy') => {
  const commands: string[] = []
  const notifyWaiting = () => ipc.onmessage({ method: 'NodeRuntime.waitingForDebugger', params: {} })
  const ipc = {
    onmessage(_message: unknown) {},
    send({ id, method }: { id: number; method: string }) {
      commands.push(method)
      if (method === 'NodeRuntime.enable') {
        if (mode === 'legacy') {
          ipc.onmessage({ error: { code: -32601, message: 'Method not found' }, id })
          return
        }
        if (mode === 'waiting') {
          notifyWaiting()
        }
      }
      if (method === 'Runtime.runIfWaitingForDebugger' && !commands.includes('Debugger.evaluateOnCallFrame')) {
        ipc.onmessage({ method: 'Debugger.paused', params: { callFrames: [{ callFrameId: 'frame' }] } })
      }
      if (method === 'Debugger.evaluateOnCallFrame' || method === 'Runtime.callFunctionOn') {
        ipc.onmessage({ id, result: { result: { objectId: 'object', type: 'object' } } })
        return
      }
      ipc.onmessage({ id, result: {} })
    },
  }
  const rpc = createRpc(ipc)
  const result = connectElectron(rpc, '', false, false, false)
  return { commands, notifyWaiting, result }
}

test('waits for Node to enter its debugger wait even if the inspector socket opens early', async () => {
  const { commands, notifyWaiting, result } = createInspector('early')
  await setImmediate()
  expect(commands).not.toContain('Runtime.runIfWaitingForDebugger')
  notifyWaiting()
  await expect(result).resolves.toMatchObject({ electronObjectId: 'object' })
  expect(commands).toContain('Runtime.runIfWaitingForDebugger')
})

test.each(['waiting', 'legacy'] as const)('handles a %s inspector during startup', async (mode) => {
  const { result } = createInspector(mode)
  await expect(result).resolves.toMatchObject({ electronObjectId: 'object' })
})
