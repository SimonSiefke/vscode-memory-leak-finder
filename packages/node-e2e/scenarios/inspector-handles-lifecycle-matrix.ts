import assert from 'node:assert/strict'
import { Session } from 'node:inspector/promises'
import type { Scenario } from '../src/types.ts'

const values = {
  map: 'new Map([[{}, new Uint8Array(16384)]])',
  closure: '((payload) => () => payload)(new Array(2048).fill(1))',
  'typed-array': 'new Uint8Array(16384)',
  proxy: 'new Proxy({ payload: new Array(2048).fill(1) }, {})',
  generator: '(function* (payload) { yield payload })(new Array(2048).fill(1))',
}
const operations: Record<string, (session: Session, objectId: string) => Promise<void>> = {
  async properties(session, objectId) {
    const { result } = await session.post('Runtime.getProperties', { objectId, ownProperties: true, generatePreview: true })
    assert(Array.isArray(result))
  },
  async child(session, objectId) {
    const { result } = await session.post('Runtime.callFunctionOn', { objectId, functionDeclaration: 'function(){return {parent:this}}' })
    assert(result.objectId)
    await session.post('Runtime.releaseObject', { objectId })
    const child = await session.post('Runtime.getProperties', { objectId: result.objectId, ownProperties: true })
    assert(child.result.some((prop) => prop.name === 'parent'))
  },
  async await(session, objectId) {
    const { result } = await session.post('Runtime.callFunctionOn', {
      objectId,
      functionDeclaration: 'function(){return Promise.resolve().then(()=>this)}',
    })
    assert(result.objectId)
    const resolved = await session.post('Runtime.awaitPromise', { promiseObjectId: result.objectId })
    assert(resolved.result.objectId)
  },
  async exception(session, objectId) {
    const { exceptionDetails } = await session.post('Runtime.callFunctionOn', {
      objectId,
      functionDeclaration: 'function(){throw this}',
      silent: true,
    })
    assert(exceptionDetails)
  },
}

export const scenarios: Record<string, Scenario> = {}
for (const [kind, expression] of Object.entries(values)) {
  for (const [operation, inspect] of Object.entries(operations)) {
    const objectGroup = kind + '-' + operation
    let session: Session
    scenarios[objectGroup] = {
      setup() {
        session = new Session()
        session.connect()
      },
      async run() {
        try {
          const { result } = await session.post('Runtime.evaluate', { expression, objectGroup })
          assert(result.objectId)
          await inspect(session, result.objectId)
        } finally {
          await session.post('Runtime.releaseObjectGroup', { objectGroup })
        }
      },
      teardown() {
        session.disconnect()
      },
    }
  }
}
