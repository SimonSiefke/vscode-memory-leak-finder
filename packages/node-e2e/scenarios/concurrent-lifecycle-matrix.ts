import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { longLivedSignal, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

type Operator = (
  source: Readable,
  visit: (value: number) => Promise<void>,
  options: { signal: AbortSignal; concurrency: number },
) => Promise<unknown>

const operators: Record<string, Operator> = {
  map: (source, visit, options) =>
    source
      .map(async (n) => {
        await visit(n)
        return n
      }, options)
      .toArray(),
  filter: (source, visit, options) =>
    source
      .filter(async (n) => {
        await visit(n)
        return n !== 1
      }, options)
      .toArray(),
  'flat-map': (source, visit, options) =>
    source
      .flatMap(async (n) => {
        await visit(n)
        return [n, n]
      }, options)
      .toArray(),
  'for-each': (source, visit, options) => source.forEach(visit, options),
  some: (source, visit, options) =>
    source.some(async (n) => {
      await visit(n)
      return false
    }, options),
}

const expectedErrors = {
  'late-error': /callback failed/,
  'source-error': /source failed/,
  'abort-first': { name: 'AbortError' },
}

export const scenarios: Record<string, Scenario> = {}
for (const [kind, operate] of Object.entries(operators)) {
  for (const end of ['reverse', 'late-error', 'source-error', 'abort-first'] as const) {
    scenarios[kind + '-' + end] = {
      async run() {
        const controller = new AbortController()
        const signal = end === 'abort-first' ? controller.signal : longLivedSignal
        const gates = Array.from({ length: 3 }, () => Promise.withResolvers<void>())
        const started = Promise.withResolvers<void>()
        const source = Readable.from(
          (async function* () {
            yield 0
            yield 1
            yield 2
            if (end === 'source-error') {
              await started.promise
              throw new Error('source failed')
            }
          })(),
        )
        const closed = waitForClose(source)
        const finished: number[] = []
        const visit = async (n: number) => {
          if (n === 2) started.resolve()
          try {
            await gates[n].promise
            if (n === 0 && end === 'abort-first') controller.abort()
          } finally {
            finished.push(n)
          }
        }
        const result = operate(source, visit, { concurrency: 3, signal })
        const done = end === 'reverse' ? result : assert.rejects(result, expectedErrors[end])
        await started.promise
        if (end === 'source-error') await closed
        if (end === 'abort-first') {
          gates[0].resolve()
          gates[1].resolve()
          gates[2].resolve()
        } else {
          if (end === 'late-error') gates[2].reject(new Error('callback failed'))
          else gates[2].resolve()
          gates[1].resolve()
          gates[0].resolve()
        }
        await done
        await closed
        assert.deepEqual(finished, end === 'abort-first' ? [0, 1, 2] : [2, 1, 0])
      },
    }
  }
}
