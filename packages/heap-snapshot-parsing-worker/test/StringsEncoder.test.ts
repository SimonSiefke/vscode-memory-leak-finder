import { expect, test } from '@jest/globals'
import { createStringsEncoder } from '../src/parts/StringsEncoder/StringsEncoder.ts'

const encode = (text: string, inputSize: number, chunkSize?: number) => {
  const chunks: string[][] = []
  const encoder = createStringsEncoder((chunk) => {
    chunks.push(JSON.parse(Buffer.from(chunk).toString()))
  }, chunkSize)
  const data = Buffer.from(text)
  let done = false
  for (let i = 0; i < data.length && !done; i += inputSize) {
    done = encoder.write(data.subarray(i, i + inputSize))
  }
  return { chunks, done, strings: chunks.flat() }
}

// Unescapes only quotes and backslashes
const getExpected = (string: string): string => {
  return JSON.stringify(string)
    .slice(1, -1)
    .replaceAll(/\\(["\\])/g, '$1')
}

test('no strings', () => {
  expect(encode(']}', 10)).toEqual({ chunks: [], done: true, strings: [] })
})

test('incomplete section', () => {
  expect(encode('"a","b', 10).done).toBe(false)
})

test('whitespace and brackets inside of strings', () => {
  expect(encode('"a]",\n "}",\r\n\t"," ]}', 10).strings).toEqual(['a]', '}', ','])
})

test('unexpected token', () => {
  expect(() => encode('"a",1]', 10)).toThrow('unexpected token 49 in strings')
})

test('only unescapes quotes and backslashes', () => {
  expect(encode(String.raw`"a\"b","c\\d","e\nf","\u00e9","\\n","\\\n","\\"]`, 100).strings).toEqual([
    'a"b',
    String.raw`c\d`,
    String.raw`e\nf`,
    String.raw`\u00e9`,
    String.raw`\n`,
    String.raw`\\n`,
    '\\',
  ])
})

test('splits into chunks and keeps long strings together', () => {
  const long = 'x'.repeat(100)
  const { chunks, done } = encode(JSON.stringify(['a', 'b', long, 'c']).slice(1), 4, 8)
  expect(done).toBe(true)
  expect(chunks.length).toBeGreaterThan(1)
  expect(chunks.flat()).toEqual(['a', 'b', long, 'c'])
})

test('all input and chunk sizes', () => {
  const strings = ['', 'a', '"', '\\', '\n', '\t,', ',', '","', ']', '}', '[', 'é', '\u0001', '😀', '\\n', '\\"', '\\\\', '\\\n', '']
  const text = JSON.stringify(strings).slice(1) + '}'
  const expected = strings.map(getExpected)
  for (let inputSize = 1; inputSize < 80; inputSize++) {
    for (const chunkSize of [1, 5, 20, 1000]) {
      const result = encode(text, inputSize, chunkSize)
      expect(result.done).toBe(true)
      expect(result.strings).toEqual(expected)
    }
  }
})
