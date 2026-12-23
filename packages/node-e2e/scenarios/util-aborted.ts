import { aborted, promisify, inherits, inspect, MIMEType, parseArgs, styleText, TextDecoder } from 'node:util'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const run = async () => {
  // The resource is unreferenced, so the pending promise must not be kept by the signal.
  void aborted(signal, {})
  await promisify((callback: (error: null) => void) => callback(null))()
  inherits(function () {}, class {} as any)
  inspect({ a: new Map([[1, new Set([2])]]) }, { depth: 5 })
  parseArgs({ args: ['-f'], options: { f: { type: 'boolean', short: 'f' } } })
  styleText('red', 'a')
  new MIMEType('text/plain; charset=utf-8')
  new TextDecoder('utf-16le').decode(new Uint8Array(4))
}
