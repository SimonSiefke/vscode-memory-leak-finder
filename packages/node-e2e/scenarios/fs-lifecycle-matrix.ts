import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, openAsBlob, unwatchFile, watchFile, writeFileSync } from 'node:fs'
import { appendFile, open, opendir, readFile, rm, watch, writeFile, type FileHandle } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { callback, longLivedSignal, noop } from '../src/helpers.ts'
import type { Scenarios } from '../src/types.ts'

const tree = 'recursive-dir'
let shared: FileHandle
let size = 1

export const scenarios: Scenarios = {
  'dir-read-queue-close': {
    setup() {
      mkdirSync('queued')
      for (const file of ['a', 'b']) writeFileSync('queued/' + file, '')
    },
    async run() {
      const dir = await opendir('queued', { bufferSize: 1 })
      await Promise.all([dir.read(), dir.read(), dir.close()])
      await (await opendir('queued')).close()
    },
  },
  'dir-recursive-early-return': {
    setup() {
      for (const name of ['a', 'b', 'c']) {
        const path = `${tree}/${name}/deep`
        mkdirSync(path, { recursive: true })
        writeFileSync(path + '/file', '')
      }
    },
    async run() {
      for await (const entry of await opendir(tree, { recursive: true, bufferSize: 1 })) {
        if (entry.isFile()) break
      }
    },
  },
  'dir-close-in-read-callback': {
    setup() {
      mkdirSync('callbacks')
      writeFileSync('callbacks/a', '')
    },
    async run() {
      const dir = await opendir('callbacks', { bufferSize: 1 })
      await callback<void>((done) =>
        dir.read((error) => {
          if (error) return done(error)
          dir.read((error) => dir.close((closeError) => done(error ?? closeError)))
        }),
      )
    },
  },
  'file-readv-close-twice': {
    setup() {
      writeFileSync('vector', 'abc')
      writeFileSync('other', 'def')
    },
    async run() {
      const file = await open('vector')
      const [result] = await Promise.all([file.readv([Buffer.alloc(1), Buffer.alloc(2)]), file.close(), file.close()])
      assert.equal(result.bytesRead, 3)
      assert.equal(await readFile('other', 'utf8'), 'def')
    },
  },
  'file-shared-write-streams': {
    async setup() {
      shared = await open('shared', 'w')
    },
    async run() {
      const stream = shared.createWriteStream({ autoClose: false, start: 0 })
      const finished = once(stream, 'finish')
      stream.end('abc')
      await finished
    },
    async teardown() {
      // Finished streams can keep a reference to the handle and prevent close from settling.
      await Promise.race([shared.close(), delay(500, undefined, { ref: false })])
    },
  },
  'file-web-byob-eof': {
    setup() {
      writeFileSync('byob', 'abc')
    },
    async run() {
      const file = await open('byob')
      const reader = file.readableWebStream({ autoClose: true }).getReader({ mode: 'byob' })
      try {
        assert.equal((await reader.read(new Uint8Array(8))).value?.byteLength, 3)
        assert((await reader.read(new Uint8Array(8))).done)
        assert.equal(file.fd, -1)
      } finally {
        reader.releaseLock()
        await file.close()
      }
    },
  },
  'file-iterable-write-throws': {
    async run() {
      let cleaned = false
      async function* chunks() {
        try {
          yield Buffer.from('abc')
          throw new Error('source failed')
        } finally {
          cleaned = true
        }
      }
      try {
        await assert.rejects(writeFile('partial', chunks()), /source failed/)
        assert(cleaned)
      } finally {
        await rm('partial', { force: true })
      }
    },
  },
  'file-backed-blob-changed': {
    async run() {
      await writeFile('changed', 'abc')
      const blob = await openAsBlob('changed')
      await appendFile('changed', 'd')
      await assert.rejects(blob.slice(0, 2).arrayBuffer(), { name: 'NotReadableError' })
    },
  },
  'watch-queue-overflow': {
    setup() {
      mkdirSync('overflow')
    },
    async run() {
      // Node expects 'error' here, while @types/node declares 'throw'.
      const iterator = watch('overflow', { maxQueue: 0, overflow: 'error' as 'throw', signal: longLivedSignal })
      const overflow = assert.rejects(iterator.next(), { code: 'ERR_FS_WATCH_QUEUE_OVERFLOW' })
      await Promise.all([overflow, writeFile('overflow/event', 'x')])
    },
  },
  'watch-file-remove-in-callback': {
    setup() {
      writeFileSync('watched', 'x')
      watchFile('watched', { interval: 10 }, noop)
    },
    async run() {
      const changed = new Promise<void>((resolve) => {
        const listener = () => {
          unwatchFile('watched', listener)
          resolve()
        }
        watchFile('watched', listener)
      })
      size = 3 - size
      await Promise.all([changed, writeFile('watched', 'x'.repeat(size))])
    },
    teardown() {
      unwatchFile('watched', noop)
    },
  },
}
