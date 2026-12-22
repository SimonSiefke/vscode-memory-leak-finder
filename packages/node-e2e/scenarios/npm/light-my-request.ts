import { Readable } from 'node:stream'
import { callback, expectError, longLivedSignal } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { endless } from './shared-http/exchange.ts'

export const packages = { 'light-my-request': '7.0.3' }

let inject: any

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: inject } = await importPackage('light-my-request'))
}

const reply = (_: any, response: any) => response.end('hello')
const readBody = (request: any, response: any) => request.on('end', () => response.end('hello')).resume()
const wait = () => {}

const run = (cycle: () => Promise<unknown>): Scenario => ({ run: cycle })

const calls: Record<string, (options: object) => Promise<unknown>> = {
  get: (options) => inject(reply, { url: '/', ...options }),
  callback: (options) => callback((done) => inject(reply, { url: '/', ...options }, done)),
  'post-body': (options) => inject(readBody, { method: 'POST', url: '/', payload: { a: 1 }, ...options }),
  'post-body-unread': (options) => inject(reply, { method: 'POST', url: '/', payload: { a: 1 }, ...options }),
  'post-stream': (options) => inject(readBody, { method: 'POST', url: '/', payload: Readable.from(['a', 'b']), ...options }),
  'streamed-response': async (options) => {
    const response = await inject(reply, { url: '/', payloadAsStream: true, ...options })
    for await (const _ of response.stream()) {
    }
  },
  'streamed-response-destroyed': async (options) => {
    const response = await inject(
      (_: any, current: any) => {
        const source = endless()
        current.once('close', () => source.destroy())
        source.pipe(current)
      },
      { url: '/', payloadAsStream: true, ...options },
    )
    response.stream().destroy()
    response.raw.res.destroy()
  },
  'response-destroyed': (options) => expectError(() => inject((_: any, response: any) => response.destroy(), { url: '/', ...options })),
  'response-error': (options) =>
    expectError(() => inject((_: any, response: any) => response.destroy(new Error('response')), { url: '/', ...options })),
  'handler-throws': (options) =>
    expectError(() =>
      inject(
        () => {
          throw new Error('handler')
        },
        { url: '/', ...options },
      ),
    ),
}

export const scenarios: Record<string, Scenario> = {
  aborted: run(() => {
    const controller = new AbortController()
    const response = inject(wait, { url: '/', signal: controller.signal })
    controller.abort()
    return expectError(() => response)
  }),
  'aborted-before': run(() => expectError(() => inject(wait, { url: '/', signal: AbortSignal.abort() }))),
  chain: run(() => inject(reply).get('/').end()),
}
for (const [name, call] of Object.entries(calls)) {
  scenarios[name] = run(() => call({}))
  scenarios[`${name}-signal`] = run(() => call({ signal: longLivedSignal }))
}
