import assert from 'node:assert/strict'
import type { Scenario } from '../src/types.ts'

const characters = {
  'utf-8': [0xf0, 0x9f, 0x98, 0x80],
  'utf-16le': [0x3d, 0xd8, 0x00, 0xde],
  'utf-16be': [0xd8, 0x3d, 0xde, 0x00],
  'shift-jis': [0x82, 0xa0],
  gb18030: [0xd6, 0xd0],
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, bytes] of Object.entries(characters)) {
  const encoding = name === 'shift-jis' ? 'shift_jis' : name
  const expected = name === 'shift-jis' ? 'あ' : name === 'gb18030' ? '中' : '😀'
  const skip = () => {
    try {
      new TextDecoder(encoding, { fatal: true })
      return undefined
    } catch {
      return encoding + ' unavailable'
    }
  }
  const fragment = new Uint8Array(bytes.slice(0, -1))
  let shared: TextDecoder
  let fatal: TextDecoder
  scenarios[name + '-split'] = {
    skip,
    setup() {
      shared = new TextDecoder(encoding)
    },
    run() {
      let text = ''
      for (const byte of bytes) text += shared.decode(Uint8Array.of(byte), { stream: true })
      assert.equal(text + shared.decode(), expected)
    },
  }
  scenarios[name + '-fatal-reset'] = {
    skip,
    setup() {
      fatal = new TextDecoder(encoding, { fatal: true })
    },
    run() {
      fatal.decode(fragment, { stream: true })
      assert.throws(() => fatal.decode(), TypeError)
      assert.equal(fatal.decode(new Uint8Array(bytes)), expected)
    },
  }
  scenarios[name + '-stream-eof'] = {
    skip,
    async run() {
      const decoder = new TextDecoderStream(encoding)
      const writer = decoder.writable.getWriter()
      const reader = decoder.readable.getReader()
      const read = reader.read()
      await writer.write(fragment)
      await writer.close()
      assert.equal((await read).value, '\uFFFD')
      assert((await reader.read()).done)
      reader.releaseLock()
      writer.releaseLock()
    },
  }
  scenarios[name + '-stream-abort'] = {
    skip,
    async run() {
      const decoder = new TextDecoderStream(encoding)
      const writer = decoder.writable.getWriter()
      const reader = decoder.readable.getReader()
      const read = assert.rejects(reader.read(), /stopped/)
      await writer.write(fragment)
      await writer.abort(new Error('stopped'))
      await read
      reader.releaseLock()
      writer.releaseLock()
    },
  }
}
