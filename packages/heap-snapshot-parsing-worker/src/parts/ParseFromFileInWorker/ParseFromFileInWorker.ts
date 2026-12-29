import { parentPort } from 'node:worker_threads'
import { parseFromFile } from '../ParseFromFile/ParseFromFile.ts'

/**
 * Parses a heap snapshot file and sends the encoded strings in a separate message before the result,
 * so that the receiver can decode the strings while this worker is still parsing the numbers.
 */
export const parseFromFileInWorker = (path: string, options?: { parseStrings?: boolean }) => {
  return parseFromFile(path, options, (stringChunks) => {
    parentPort?.postMessage(
      { stringChunks },
      stringChunks.map((chunk) => chunk.buffer),
    )
  })
}
