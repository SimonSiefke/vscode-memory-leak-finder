import { parseFromFileInWorker } from '../ParseFromFileInWorker/ParseFromFileInWorker.ts'
import { parseFromJson } from '../ParseFromJson/ParseFromJson.ts'

export const commandMap = {
  'HeapSnapshot.parse': parseFromFileInWorker,
  'HeapSnapshot.parseFromJson': parseFromJson,
}
