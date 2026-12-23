import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isMemoryLeak } from '../src/isMemoryLeak.ts'

const growth = { name: 'a', cycles: 1000, heap: 0, external: 0, rss: 0 }

test('no growth is not a leak', () => {
  assert.equal(isMemoryLeak(growth), false)
  assert.equal(isMemoryLeak({ ...growth, heap: -5000, rss: -5000 }), false)
})

test('heap, external and native growth are leaks', () => {
  assert.equal(isMemoryLeak({ ...growth, heap: 1000 }), true)
  assert.equal(isMemoryLeak({ ...growth, external: 1000 }), true)
  assert.equal(isMemoryLeak({ ...growth, rss: 80_000 }), true)
})

test('small totals and small resident set growth are noise', () => {
  assert.equal(isMemoryLeak({ ...growth, cycles: 15, heap: 1000 }), false)
  assert.equal(isMemoryLeak({ ...growth, rss: 1000 }), false)
})
