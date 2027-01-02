import type { ByteRange } from '../ByteRange/ByteRange.ts'
import { encodeStringsChunk } from '../EncodeStringsChunk/EncodeStringsChunk.ts'
import { parseNumbersChunk } from '../ParseNumbersChunk/ParseNumbersChunk.ts'

export interface Chunk extends ByteRange {
  readonly type: 'numbers' | 'strings'
}

export interface ParsedChunk {
  readonly data: Uint32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>
  readonly index: number
}

/**
 * Parses chunks until none are left. Several threads can call this at the same time with the same arguments,
 * every thread then parses the next chunk that no other thread has started to parse.
 */
export const parseChunks = (buffer: Uint8Array, chunks: readonly Chunk[], nextChunk: Int32Array): readonly ParsedChunk[] => {
  const results: ParsedChunk[] = []
  while (true) {
    const index = Atomics.add(nextChunk, 0, 1)
    if (index >= chunks.length) {
      return results
    }
    const { end, start, type } = chunks[index]
    const bytes = buffer.subarray(start, end)
    results.push({ data: type === 'numbers' ? parseNumbersChunk(bytes) : encodeStringsChunk(bytes), index })
  }
}
