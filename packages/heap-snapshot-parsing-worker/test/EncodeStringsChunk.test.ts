import { expect, test } from '@jest/globals'
import { encodeStringsChunk } from '../src/parts/EncodeStringsChunk/EncodeStringsChunk.ts'

const decode = (text: string): readonly string[] => JSON.parse(Buffer.from(encodeStringsChunk(Buffer.from(text))).toString())

test('encodeStringsChunk - empty', () => {
  expect(decode('')).toEqual([])
})

test('encodeStringsChunk - ignores trailing separator', () => {
  expect(decode('"a","b",')).toEqual(['a', 'b'])
  expect(decode('"a","b",\n')).toEqual(['a', 'b'])
})

test('encodeStringsChunk - only unescapes quotes and backslashes', () => {
  expect(decode(String.raw`"a\"b","c\\d","e\nf","\u00e9","\\n","\\\n","\\"`)).toEqual([
    'a"b',
    String.raw`c\d`,
    String.raw`e\nf`,
    String.raw`\u00e9`,
    String.raw`\n`,
    String.raw`\\n`,
    '\\',
  ])
})
