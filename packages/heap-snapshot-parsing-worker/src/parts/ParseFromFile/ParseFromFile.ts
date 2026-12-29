import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { createHeapSnapshotWriteStream } from '../HeapSnapshotWriteStream/HeapSnapshotWriteStream.ts'
import { type OnStringChunks, parseFromFileFast } from '../ParseFromFileFast/ParseFromFileFast.ts'

/**
 * Parses a heap snapshot file and returns the parsed data with transferable arrays.
 * When onStringChunks was called, the strings were passed to it as encoded JSON arrays and are missing in the result.
 * @param {string} path - The file path to the heap snapshot
 * @param {Object} options - Options for parsing
 * @param {boolean} [options.parseStrings=false] - Whether to parse and return strings
 * @param {Function} onStringChunks - Called at most once with the encoded strings
 * @returns {Promise<{metaData: any, nodes: Uint32Array, edges: Uint32Array, locations: Uint32Array, strings: string[]}>} Promise containing parsed heap snapshot data with transferable arrays
 */
export const parseFromFile = async (
  path: string,
  options: { parseStrings?: boolean } = { parseStrings: false },
  onStringChunks: OnStringChunks,
) => {
  const fastResult = await parseFromFileFast(path, options, onStringChunks)
  if (fastResult) {
    return fastResult
  }
  const readStream = createReadStream(path)
  const writeStream = createHeapSnapshotWriteStream(options)
  await pipeline(readStream, writeStream)
  const result = writeStream.getResult()
  return result
}
