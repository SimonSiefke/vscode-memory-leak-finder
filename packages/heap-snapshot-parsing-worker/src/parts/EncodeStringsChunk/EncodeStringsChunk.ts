import { createStringsEncoder } from '../StringsEncoder/StringsEncoder.ts'

/**
 * Converts a part of the strings section, which must only contain complete strings, to a single JSON array.
 */
export const encodeStringsChunk = (data: Uint8Array): Uint8Array<ArrayBuffer> => {
  let result: Uint8Array<ArrayBuffer> = new TextEncoder().encode('[]')
  // With the smallest chunk size, everything is flushed at the end of the write
  const encoder = createStringsEncoder((chunk) => {
    result = chunk
  }, 1)
  encoder.write(data)
  return result
}
