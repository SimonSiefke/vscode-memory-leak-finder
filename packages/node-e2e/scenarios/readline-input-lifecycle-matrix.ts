import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import readline from 'node:readline'
import { PassThrough, Writable } from 'node:stream'
import { longLivedSignal } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

const answer = 'sample'
const output = new Writable({
  write(_chunk, _encoding, done) {
    done()
  },
})
const consume: Record<string, (lines: readline.Interface) => Promise<unknown>> = {
  question: (lines) => new Promise((resolve) => lines.question('>', { signal: longLivedSignal }, resolve)),
  prompt: async (lines) => {
    lines.prompt()
    return (await once(lines, 'line', { signal: longLivedSignal }))[0]
  },
  iterator: async (lines) => {
    const iterator = lines[Symbol.asyncIterator]()
    return (await iterator.next()).value
  },
  'line-events': async (lines) => {
    const reader = on(lines, 'line', { close: ['close'], signal: longLivedSignal })
    return (await reader.next()).value?.[0]
  },
  history: async (lines) => {
    const [history] = await once(lines, 'history', { signal: longLivedSignal })
    return history[0]
  },
}

export const scenarios: Record<string, Scenario> = {}
for (const [kind, read] of Object.entries(consume)) {
  for (const end of ['eof', 'dispose', 'abort', 'control-d']) {
    let input: PassThrough
    scenarios[kind + '-' + end] = {
      skip: () => (end === 'dispose' && !(Symbol.dispose in readline.Interface.prototype) ? 'readline disposal unavailable' : undefined),
      setup() {
        input = new PassThrough()
      },
      async run() {
        const controller = new AbortController()
        const lines = readline.createInterface({ input, output, terminal: true, signal: controller.signal })
        const closed = once(lines, 'close')
        const result = read(lines)
        input.write(answer + '\r')
        assert.equal(await result, answer)
        switch (end) {
          case 'eof':
            input.end()
            break
          case 'dispose':
            lines[Symbol.dispose]()
            break
          case 'abort':
            controller.abort()
            break
          case 'control-d':
            input.write('\x04')
            break
        }
        await closed
        if (end === 'eof') input = new PassThrough()
      },
      teardown() {
        input.destroy()
      },
    }
  }
}
