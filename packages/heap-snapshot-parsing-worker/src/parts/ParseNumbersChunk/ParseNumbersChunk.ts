import { parseHeapSnapshotArray } from '../ParseHeapSnapshotArray/ParseHeapSnapshotArray.ts'

export const parseNumbersChunk = (data: Uint8Array): Uint32Array<ArrayBuffer> => {
  // Every number except the last one is followed by a separator
  const array = new Uint32Array((data.length + 1) >>> 1)
  const { arrayIndex, currentNumber, hasDigits } = parseHeapSnapshotArray(data, array, 0)
  if (!hasDigits) {
    return array.subarray(0, arrayIndex)
  }
  array[arrayIndex] = currentNumber
  return array.subarray(0, arrayIndex + 1)
}
