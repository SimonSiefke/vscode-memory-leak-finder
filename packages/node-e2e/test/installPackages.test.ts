import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getManifest } from '../src/installPackages.ts'
import { selectScenarios } from '../src/selectScenarios.ts'

test('overrides replace direct and nested versions', () => {
  const { dependencies, overrides } = getManifest({ a: '1.0.0', b: '1.0.0' }, { a: 'file:/a.tgz', c: '2.0.0' })
  assert.deepEqual(dependencies, { a: 'file:/a.tgz', b: '1.0.0' })
  assert.deepEqual(overrides, { a: 'file:/a.tgz', c: '2.0.0' })
})

test('package scenarios are only selected explicitly', () => {
  const names = ['http-server', 'npm-ws/client-close']
  assert.deepEqual(selectScenarios(names, undefined), ['http-server'])
  assert.deepEqual(selectScenarios(names, '^npm-ws'), ['npm-ws/client-close'])
})
