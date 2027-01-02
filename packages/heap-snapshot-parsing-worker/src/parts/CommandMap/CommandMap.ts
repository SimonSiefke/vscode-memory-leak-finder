import { parseChunks } from '../ParseChunks/ParseChunks.ts'
import { parseFromFileInWorker } from '../ParseFromFileInWorker/ParseFromFileInWorker.ts'
import { parseFromJson } from '../ParseFromJson/ParseFromJson.ts'
import { readFileBlocks } from '../ReadFileBlocks/ReadFileBlocks.ts'

export const commandMap = {
  'HeapSnapshot.parse': parseFromFileInWorker,
  'HeapSnapshot.parseChunks': parseChunks,
  'HeapSnapshot.parseFromJson': parseFromJson,
  'HeapSnapshot.readFileBlocks': readFileBlocks,
}
