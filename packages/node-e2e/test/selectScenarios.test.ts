import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupScenarios, selectScenarios } from '../src/selectScenarios.ts'

const names = ['control-retained-function', 'http-server', 'http2-server', 'net-socket']

test('selects everything except controls by default', () => {
  assert.deepEqual(selectScenarios(names, undefined), ['http-server', 'http2-server', 'net-socket'])
})

test('selects by comma-separated patterns', () => {
  assert.deepEqual(selectScenarios(names, '^http-,net'), ['http-server', 'net-socket'])
})

test('selects a control only by its exact name', () => {
  assert.deepEqual(selectScenarios(names, 'control-retained-function'), ['control-retained-function'])
  assert.throws(() => selectScenarios(names, 'control'), /No scenario matches/)
})

test('groups only scenarios of the same file', () => {
  const refs = ['a', 'a', 'a', 'b'].map((path, index) => ({ path, index }))
  assert.deepEqual(
    groupScenarios(refs, 2).map((group) => group.map((ref) => ref.index)),
    [[0, 1], [2], [3]],
  )
})
