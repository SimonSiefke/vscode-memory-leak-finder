import assert from 'node:assert/strict'
import { createReadStream, createWriteStream } from 'node:fs'
import { appendFile, chmod, copyFile, open, readFile, rename, stat, truncate, unlink, utimes, writeFile } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'

const content = 'one\ntwo\n'
const check = async (path: string, expected = content) => assert.equal(await readFile(path, 'utf8'), expected)

// Each workload starts with the same small input file. Reuse names to avoid growing the directory cache.
export const files = {
  'read-whole': () => check('input'),
  'positioned-read': async () => {
    await using file = await open('input')
    const buffer = Buffer.alloc(3)
    assert.equal((await file.read(buffer, 0, 3, 4)).bytesRead, 3)
    assert.equal(buffer.toString(), 'two')
  },
  'scatter-read': async () => {
    await using file = await open('input')
    const parts = [Buffer.alloc(4), Buffer.alloc(4)]
    assert.equal((await file.readv(parts)).bytesRead, 8)
    assert.equal(Buffer.concat(parts).toString(), content)
  },
  'line-iterator': async () => {
    await using file = await open('input')
    const lines = []
    for await (const line of file.readLines({ autoClose: false })) lines.push(line)
    assert.deepEqual(lines, ['one', 'two'])
  },
  'range-stream': async () => {
    const chunks = await createReadStream('input', { start: 1, end: 3 }).toArray()
    assert.equal(Buffer.concat(chunks).toString(), 'ne\n')
  },
  'exclusive-create': async () => {
    await writeFile('output', content, { flag: 'wx' })
    await check('output')
    await unlink('output')
  },
  append: async () => {
    await writeFile('output', 'one\n')
    await appendFile('output', 'two\n')
    await check('output')
    await unlink('output')
  },
  'positioned-write': async () => {
    await using file = await open('output', 'w+')
    await file.write('two\n', 4)
    await file.write('one\n', 0)
    await check('output')
    await unlink('output')
  },
  'gather-write': async () => {
    await using file = await open('output', 'w')
    const { bytesWritten } = await file.writev([Buffer.from('one\n'), Buffer.from('two\n')])
    assert.equal(bytesWritten, 8)
    await unlink('output')
  },
  'stream-copy': async () => {
    await pipeline(createReadStream('input'), createWriteStream('output'))
    await check('output')
    await unlink('output')
  },
  'copy-file': async () => {
    await copyFile('input', 'output')
    await check('output')
    await unlink('output')
  },
  'atomic-replace': async () => {
    await writeFile('output', 'old')
    await writeFile('staging', content)
    await rename('staging', 'output')
    await check('output')
    await unlink('output')
  },
  'truncate-shrink': async () => {
    await copyFile('input', 'output')
    await truncate('output', 4)
    await check('output', 'one\n')
    await unlink('output')
  },
  'truncate-extend': async () => {
    await using file = await open('output', 'w+')
    await file.truncate(8192)
    assert.equal((await file.stat()).size, 8192)
    await unlink('output')
  },
  'sparse-write': async () => {
    await using file = await open('output', 'w+')
    await file.write('x', 1024 * 1024)
    const buffer = Buffer.alloc(2)
    await file.read(buffer, 0, 2, 1024 * 1024 - 1)
    assert.deepEqual(buffer, Buffer.from([0, 120]))
    await unlink('output')
  },
  'read-after-unlink': async () => {
    await copyFile('input', 'output')
    await using file = await open('output')
    await unlink('output')
    assert.equal((await file.stat()).nlink, 0)
    assert.equal(await file.readFile('utf8'), content)
  },
  'read-after-replace': async () => {
    await writeFile('output', 'old')
    await using file = await open('output')
    await copyFile('input', 'staging')
    await rename('staging', 'output')
    assert.equal(await file.readFile('utf8'), 'old')
    await check('output')
    await unlink('output')
  },
  'independent-offsets': async () => {
    await using first = await open('input')
    await using second = await open('input')
    await first.read(Buffer.alloc(4))
    assert.equal(await second.readFile('utf8'), content)
    assert.equal(await first.readFile('utf8'), 'two\n')
  },
  'mode-change': async () => {
    await writeFile('output', '')
    await chmod('output', 0o640)
    assert.equal((await stat('output')).mode & 0o777, 0o640)
    await unlink('output')
  },
  'timestamp-change': async () => {
    await writeFile('output', '')
    await utimes('output', 1700000000, 1700000001)
    assert.equal((await stat('output')).mtimeMs, 1700000001000)
    await unlink('output')
  },
  sync: async () => {
    await using file = await open('output', 'w')
    await file.writeFile(content)
    await file.sync()
    await check('output')
    await unlink('output')
  },
  datasync: async () => {
    await using file = await open('output', 'w')
    await file.writeFile(content)
    await file.datasync()
    await check('output')
    await unlink('output')
  },
  'dev-zero-read': async () => {
    await using file = await open('/dev/zero')
    const block = Buffer.alloc(4096, 1)
    assert.equal((await file.read(block)).bytesRead, 4096)
    assert.equal(
      block.every((byte) => byte === 0),
      true,
    )
  },
  'dev-null-write': async () => {
    await using file = await open('/dev/null', 'w')
    assert.equal((await file.write(Buffer.alloc(4096))).bytesWritten, 4096)
  },
}
