import { expect, test } from '@jest/globals'
import * as DevtoolsProtocolLayerTree from '../src/parts/DevtoolsProtocolLayerTree/DevtoolsProtocolLayerTree.js'

const createSession = () => {
  const calls = []
  const session = {
    async invoke(method, params) {
      calls.push([method, params])
      return { id: 1, result: {} }
    },
  }
  return {
    calls,
    session,
  }
}

test('enable invokes LayerTree.enable', async () => {
  const { calls, session } = createSession()

  await DevtoolsProtocolLayerTree.enable(session)

  expect(calls).toEqual([['LayerTree.enable', {}]])
})

test('disable invokes LayerTree.disable', async () => {
  const { calls, session } = createSession()

  await DevtoolsProtocolLayerTree.disable(session)

  expect(calls).toEqual([['LayerTree.disable', {}]])
})
