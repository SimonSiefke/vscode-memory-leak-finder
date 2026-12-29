import { expect, test } from '@jest/globals'
import { decodeStringChunks } from '../src/parts/DecodeStringChunks/DecodeStringChunks.ts'

test('decodeStringChunks', () => {
  expect(decodeStringChunks([])).toEqual([])
  expect(decodeStringChunks([Buffer.from('["a","b"]')])).toEqual(['a', 'b'])
  expect(decodeStringChunks([Buffer.from('["a"]'), Buffer.from('["é","😀"]')])).toEqual(['a', 'é', '😀'])
})
