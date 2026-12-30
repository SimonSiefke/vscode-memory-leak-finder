import { expect, test } from '@jest/globals'
import { decodeStringsChunk } from '../src/parts/DecodeStringsChunk/DecodeStringsChunk.ts'

test('decodeStringsChunk', () => {
  expect(decodeStringsChunk(Buffer.from('["a","b"]'))).toEqual(['a', 'b'])
  expect(decodeStringsChunk(Buffer.from('["é","😀"]'))).toEqual(['é', '😀'])
})
