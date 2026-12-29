import type { ByteRange } from '../ByteRange/ByteRange.ts'

const CHAR_BACKSLASH = 92
const CHAR_COMMA = 44
const CHAR_OPENING_BRACKET = 91
const STRING_SEPARATOR = '","'

type FindChunkEnd = (buffer: Buffer, index: number) => number

const splitByteRange = (buffer: Buffer, range: ByteRange, chunkSize: number, findChunkEnd: FindChunkEnd): readonly ByteRange[] => {
  const chunks: ByteRange[] = []
  let { start } = range
  while (range.end - start > chunkSize) {
    const end = findChunkEnd(buffer, start + chunkSize)
    if (end === -1 || end >= range.end) {
      break
    }
    chunks.push({ end, start })
    start = end
  }
  if (start < range.end) {
    chunks.push({ end: range.end, start })
  }
  return chunks
}

const findNumbersChunkEnd: FindChunkEnd = (buffer, index) => {
  return buffer.indexOf(CHAR_COMMA, index) + 1 || -1
}

const findStringsChunkEnd: FindChunkEnd = (buffer, index) => {
  while (true) {
    const separatorIndex = buffer.indexOf(STRING_SEPARATOR, index, 'latin1')
    if (separatorIndex === -1) {
      return -1
    }
    // The first quote must be the end of a string. After a backslash it is part of a string,
    // and after a comma, a bracket or whitespace it might be the start of the string ","
    const previous = buffer[separatorIndex - 1]
    if (previous > 32 && previous !== CHAR_BACKSLASH && previous !== CHAR_COMMA && previous !== CHAR_OPENING_BRACKET) {
      return separatorIndex + 2
    }
    index = separatorIndex + 1
  }
}

/**
 * Splits a range of comma-separated numbers into chunks of about chunkSize bytes, which can be parsed independently.
 */
export const splitNumbersRange = (buffer: Buffer, range: ByteRange, chunkSize: number): readonly ByteRange[] => {
  return splitByteRange(buffer, range, chunkSize, findNumbersChunkEnd)
}

/**
 * Splits a range of comma-separated JSON strings into chunks of about chunkSize bytes, which can be parsed independently.
 */
export const splitStringsRange = (buffer: Buffer, range: ByteRange, chunkSize: number): readonly ByteRange[] => {
  return splitByteRange(buffer, range, chunkSize, findStringsChunkEnd)
}
