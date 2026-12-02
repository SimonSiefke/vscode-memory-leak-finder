import { expect, test } from '@jest/globals'
import * as DevtoolsProtocolAccessibility from '../src/parts/DevtoolsProtocolAccessibility/DevtoolsProtocolAccessibility.js'

const createSession = (result) => {
  const calls = []
  const session = {
    async invoke(method, params) {
      calls.push([method, params])
      return result
    },
  }
  return {
    calls,
    session,
  }
}

test('enable and disable invoke the Accessibility domain', async () => {
  const { calls, session } = createSession({ id: 1, result: {} })

  await DevtoolsProtocolAccessibility.enable(session)
  await DevtoolsProtocolAccessibility.disable(session)

  expect(calls).toEqual([
    ['Accessibility.enable', {}],
    ['Accessibility.disable', {}],
  ])
})

test('getFullAXTree returns the nodes', async () => {
  const nodes = [{ ignored: false, nodeId: '1' }]
  const { calls, session } = createSession({ id: 1, result: { nodes } })

  expect(await DevtoolsProtocolAccessibility.getFullAXTree(session, {})).toEqual({ nodes })
  expect(calls).toEqual([['Accessibility.getFullAXTree', {}]])
})

test('getFullAXTree surfaces protocol errors', async () => {
  const { session } = createSession({ error: { code: -32601, message: "'Accessibility.getFullAXTree' wasn't found" } })

  await expect(DevtoolsProtocolAccessibility.getFullAXTree(session, {})).rejects.toThrow("'Accessibility.getFullAXTree' wasn't found")
})
