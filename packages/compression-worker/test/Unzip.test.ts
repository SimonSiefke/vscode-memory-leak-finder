import { expect, test } from '@jest/globals'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { unzip } from '../src/parts/Unzip/Unzip.ts'

const deflateMethod = 8

const createDeflatedZip = (fileName: string, content: Buffer): Buffer => {
  const name = Buffer.from(fileName)
  const compressed = deflateRawSync(content)
  const checksum = crc32(content)
  const localHeader = Buffer.alloc(30)
  localHeader.writeUInt32LE(0x04034b50, 0)
  localHeader.writeUInt16LE(20, 4)
  localHeader.writeUInt16LE(deflateMethod, 8)
  localHeader.writeUInt32LE(checksum, 14)
  localHeader.writeUInt32LE(compressed.length, 18)
  localHeader.writeUInt32LE(content.length, 22)
  localHeader.writeUInt16LE(name.length, 26)
  const centralHeader = Buffer.alloc(46)
  centralHeader.writeUInt32LE(0x02014b50, 0)
  centralHeader.writeUInt16LE(20, 4)
  centralHeader.writeUInt16LE(20, 6)
  centralHeader.writeUInt16LE(deflateMethod, 10)
  centralHeader.writeUInt32LE(checksum, 16)
  centralHeader.writeUInt32LE(compressed.length, 20)
  centralHeader.writeUInt32LE(content.length, 24)
  centralHeader.writeUInt16LE(name.length, 28)
  const centralDirectoryOffset = localHeader.length + name.length + compressed.length
  const endOfCentralDirectory = Buffer.alloc(22)
  endOfCentralDirectory.writeUInt32LE(0x06054b50, 0)
  endOfCentralDirectory.writeUInt16LE(1, 8)
  endOfCentralDirectory.writeUInt16LE(1, 10)
  endOfCentralDirectory.writeUInt32LE(centralHeader.length + name.length, 12)
  endOfCentralDirectory.writeUInt32LE(centralDirectoryOffset, 16)
  return Buffer.concat([localHeader, name, compressed, centralHeader, name, endOfCentralDirectory])
}

// Regression: extract-zip with yauzl 2.x never settled on Node 26 for deflated
// entries of this size, which hung the ffmpeg download before video recording.
test('extracts a deflated zip entry', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'compression-worker-unzip-'))
  try {
    const inFile = join(directory, 'archive.zip')
    const outDir = join(directory, 'out')
    const content = randomBytes(100_000)
    await writeFile(inFile, createDeflatedZip('data.bin', content))

    await unzip(inFile, outDir)

    expect(await readFile(join(outDir, 'data.bin'))).toEqual(content)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 10_000)
