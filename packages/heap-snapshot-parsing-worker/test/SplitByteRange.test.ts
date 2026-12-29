import { expect, test } from '@jest/globals'
import { splitNumbersRange, splitStringsRange } from '../src/parts/SplitByteRange/SplitByteRange.ts'

const split = (fn: typeof splitNumbersRange, text: string, chunkSize: number): readonly string[] => {
  const buffer = Buffer.from(text)
  return fn(buffer, { end: buffer.length, start: 0 }, chunkSize).map(({ end, start }) => buffer.toString('utf8', start, end))
}

test('splitNumbersRange - splits after commas', () => {
  expect(split(splitNumbersRange, '11,22,33,44', 4)).toEqual(['11,22,', '33,44'])
})

test('splitNumbersRange - empty range', () => {
  expect(split(splitNumbersRange, '', 4)).toEqual([])
})

test('splitStringsRange - splits between strings', () => {
  expect(split(splitStringsRange, '"aa","bb","cc"', 2)).toEqual(['"aa",', '"bb",', '"cc"'])
})

test('splitStringsRange - does not split inside of strings that look like separators', () => {
  for (const strings of [
    ['a', ',', 'b'],
    [',', ',', ',', 'a'],
    ['","', 'a"', ',b', '"', ',', '\\', ',', '', '', 'c,', ',d', 'e'],
  ]) {
    const text = JSON.stringify(strings).slice(1, -1)
    for (let chunkSize = 0; chunkSize < text.length; chunkSize++) {
      const chunks = split(splitStringsRange, text, chunkSize)
      expect(chunks.join('')).toBe(text)
      expect(chunks.flatMap((chunk) => JSON.parse(`[${chunk.replace(/,$/, '')}]`))).toEqual(strings)
    }
  }
})
