import { closeSync, openSync, readSync } from 'node:fs'

const BLOCK_SIZE = 4 * 1024 * 1024

/**
 * Reads a file into a shared buffer. Several threads can call this at the same time with the same buffer and counter,
 * every thread then reads the next block that no other thread has started to read.
 */
export const readFileBlocks = (path: string, buffer: Uint8Array, nextBlock: Int32Array): void => {
  const fd = openSync(path, 'r')
  try {
    while (true) {
      let position = Atomics.add(nextBlock, 0, 1) * BLOCK_SIZE
      if (position >= buffer.length) {
        return
      }
      const end = Math.min(position + BLOCK_SIZE, buffer.length)
      while (position < end) {
        const bytesRead = readSync(fd, buffer, position, end - position, position)
        if (bytesRead === 0) {
          throw new Error('Heap snapshot file ended unexpectedly')
        }
        position += bytesRead
      }
    }
  } finally {
    closeSync(fd)
  }
}
