import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import type { OnStringsChunk } from '../StringsEncoder/StringsEncoder.ts'
import { createHeapSnapshotWriteStream } from '../HeapSnapshotWriteStream/HeapSnapshotWriteStream.ts'
import { parseFromFileFast } from '../ParseFromFileFast/ParseFromFileFast.ts'

/**
 * Parses a heap snapshot file and returns the parsed data with transferable arrays
 * @param {string} path - The file path to the heap snapshot
 * @param {Object} options - Options for parsing
 * @param {boolean} [options.parseStrings=false] - Whether to parse and return strings
 * @param {Function} [options.onStringsChunk] - Receives the strings as encoded JSON arrays. They are then missing in the result
 * @returns {Promise<{metaData: any, nodes: Uint32Array, edges: Uint32Array, locations: Uint32Array, strings: string[]}>} Promise containing parsed heap snapshot data with transferable arrays
 */
export const parseFromFile = async (
  path: string,
  options: { onStringsChunk?: OnStringsChunk; parseEdges?: boolean; parseNodes?: boolean; parseStrings?: boolean } = {
    parseStrings: false,
  },
) => {
  const fastResult = await parseFromFileFast(path, options)
  if (fastResult) {
    return fastResult
  }
  const readStream = createReadStream(path)
  const writeStream = createHeapSnapshotWriteStream(options)
  await pipeline(readStream, writeStream)
  return writeStream.getResult()
}
