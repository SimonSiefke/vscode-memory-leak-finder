import { isAscii } from 'node:buffer'

const decode = (chunk: Uint8Array): string => {
  const buffer = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
  // V8 escapes all non-ascii characters. Latin1 decoding is faster and keeps the strings in one-byte representation
  return buffer.toString(isAscii(buffer) ? 'latin1' : 'utf8')
}

/**
 * Decodes the strings of a heap snapshot, which the parsing worker sends as chunks that each contain a JSON array.
 */
export const decodeStringChunks = (chunks: readonly Uint8Array[]): readonly string[] => {
  const parsed: string[][] = chunks.map((chunk) => JSON.parse(decode(chunk)))
  return parsed.length === 1 ? parsed[0] : parsed.flat()
}
