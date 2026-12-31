import { parentPort } from 'node:worker_threads'
import type { OnStringsChunk } from '../StringsEncoder/StringsEncoder.ts'
import { parseFromFile } from '../ParseFromFile/ParseFromFile.ts'

const sendStringsChunk: OnStringsChunk = (stringsChunk) => {
  parentPort?.postMessage({ stringsChunk }, [stringsChunk.buffer])
}

/**
 * Parses a heap snapshot file and sends the encoded strings in separate messages before the result.
 * Transferring them is free, and parsing them in the receiving thread is faster than cloning the parsed strings.
 */
export const parseFromFileInWorker = (
  path: string,
  options: { parseEdges?: boolean; parseNodes?: boolean; parseStrings?: boolean } = {},
) => {
  return parseFromFile(path, { ...options, onStringsChunk: sendStringsChunk })
}
