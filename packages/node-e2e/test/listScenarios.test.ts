import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { listScenarios } from '../src/listScenarios.ts'

const refs = await listScenarios()
const find = (name: string) => refs.find((ref) => ref.name === name)

test('shared scenarios run in Node.js and Bun', () => {
  assert.deepEqual(find('net-ipc-server')?.runtimes, ['node', 'bun'])
})

test('scenarios in nodeOnly run in Node.js only', () => {
  assert.deepEqual(find('sqlite-v8-matrix/v8-serializer')?.runtimes, ['node'])
})

test('scenarios of the bun folder run in Bun only', () => {
  const bun = refs.filter((ref) => ref.name.startsWith('bun-'))
  assert.ok(bun.length > 1000)
  assert.ok(bun.every((ref) => ref.runtimes.length === 1 && ref.runtimes[0] === 'bun'))
})

test('npm scenarios run in Node.js only', () => {
  const npm = refs.filter((ref) => ref.name.startsWith('npm-'))
  assert.ok(npm.length > 0)
  assert.ok(npm.every((ref) => !ref.runtimes.includes('bun')))
})

test('the lifecycle guide lists each runnable Node.js scenario in its matrices once', async () => {
  const guide = await readFile(new URL('../lifecycle-scenarios.md', import.meta.url), 'utf8')
  const documented = Array.from(guide.matchAll(/`([\w-]+-lifecycle-matrix\/[\w-]+)`/g), (match) => match[1])
  const actual = refs.filter((ref) => ref.runtimes.includes('node') && ref.name.includes('-lifecycle-matrix/')).map((ref) => ref.name)
  assert.equal(documented.length, 300)
  assert.deepEqual(documented.toSorted(), actual.toSorted())
})
