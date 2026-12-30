import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareOpenFiles } from '../src/compareOpenFiles.ts'

test('reports kinds that grow in every cycle', () => {
  assert.deepEqual(compareOpenFiles({ 'open file': 20, 'open pipe': 3 }, { 'open file': 23, 'open pipe': 20, 'open socket': 17 }, 17), [
    { name: 'open pipe', count: 20, delta: 17 },
    { name: 'open socket', count: 17, delta: 17 },
  ])
})
