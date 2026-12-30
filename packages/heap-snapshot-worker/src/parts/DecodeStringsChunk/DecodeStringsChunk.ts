import { isAscii } from 'node:buffer'

/**
 * Decodes some of the strings of a heap snapshot, which the parsing worker sends as JSON arrays.
 */
export const decodeStringsChunk = (chunk: Uint8Array): readonly string[] => {
  const buffer = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
  // V8 escapes all non-ascii characters in heap snapshots, and decoding latin1 is faster than decoding utf8
  return JSON.parse(buffer.toString(isAscii(buffer) ? 'latin1' : 'utf8'))
}
