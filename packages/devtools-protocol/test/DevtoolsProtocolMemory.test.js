import { expect, test } from '@jest/globals'
import * as DevtoolsProtocolMemory from '../src/parts/DevtoolsProtocolMemory/DevtoolsProtocolMemory.js'

/** @typedef {import('../src/parts/DevtoolsRpc/DevtoolsRpc.js').DevtoolsResponse} DevtoolsResponse */

const createSession = () => {
  /** @type {[string, unknown][]} */
  const calls = []
  const session = {
    /**
     * @param {string} method
     * @param {unknown} params
     * @returns {Promise<DevtoolsResponse>}
     */
    async invoke(method, params) {
      calls.push([method, params])
      return { result: {} }
    },
  }
  return {
    calls,
    session,
  }
}

test('startSampling invokes Memory.startSampling with the exact parameters', async () => {
  const { calls, session } = createSession()
  const options = {
    samplingInterval: 32 * 1024,
    suppressRandomness: false,
  }

  await DevtoolsProtocolMemory.startSampling(session, options)

  expect(calls).toEqual([['Memory.startSampling', options]])
})

test('getSamplingProfile invokes Memory.getSamplingProfile with the exact parameters', async () => {
  const { calls, session } = createSession()

  await DevtoolsProtocolMemory.getSamplingProfile(session, {})

  expect(calls).toEqual([['Memory.getSamplingProfile', {}]])
})

test('stopSampling invokes Memory.stopSampling with the exact parameters', async () => {
  const { calls, session } = createSession()

  await DevtoolsProtocolMemory.stopSampling(session, {})

  expect(calls).toEqual([['Memory.stopSampling', {}]])
})
