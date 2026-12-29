import { expect, test } from '@jest/globals'
import { encodeStringsChunk } from '../src/parts/EncodeStringsChunk/EncodeStringsChunk.ts'
import { parseStringArray } from '../src/parts/WriteStringArrayData/WriteStringArrayData.ts'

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

test('encodeStringsChunk - matches the streaming parser', () => {
  const parts = ['a', '"', '\\', '\n', '\t', ',', ']', '}', 'é', '\u0001', '😀', 'n', 'u0041']
  let seed = 1
  const random = (max: number): number => {
    seed = (seed * 48_271) % 2_147_483_647
    return seed % max
  }
  for (let i = 0; i < 500; i++) {
    const strings = Array.from({ length: random(6) }, () => Array.from({ length: random(8) }, () => parts[random(parts.length)]).join(''))
    const text = JSON.stringify(strings).slice(1, -1)
    const expected: string[] = []
    parseStringArray(Buffer.from(text + ']'), expected)
    expect(decode(text)).toEqual(expected)
  }
})
