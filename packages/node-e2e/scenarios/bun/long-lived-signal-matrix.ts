import { readFile, writeFile } from 'node:fs/promises'
import { expectError, ignoreError, longLivedSignal, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = 'x'.repeat(200_000)
const signal = longLivedSignal
let server: any

export const load = async () => {
  await writeFile('signal.txt', large)
  server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (request: Request) => (request.url.endsWith('/echo') ? new Response(request.body) : new Response(large)),
  })
}

// The signal is never aborted. Finished operations must not stay registered on it.
export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
const stream = () => new Blob([large]).stream()

add('fetch', async () => (await fetch(server.url, { signal })).text())
add('fetch-body-unread', () => fetch(server.url, { signal }))
add('fetch-body-canceled', async () => (await fetch(server.url, { signal })).body!.cancel())
add('fetch-post-stream', async () => (await fetch(new URL('/echo', server.url), { signal, method: 'POST', body: stream() })).text())
add('fetch-post-file', async () =>
  (await fetch(new URL('/echo', server.url), { signal, method: 'POST', body: Bun.file('signal.txt') })).text(),
)
add('fetch-refused', () => expectError(() => fetch('http://127.0.0.1:1', { signal })))
add('fetch-invalid-url', () => expectError(() => fetch('http://', { signal })))
add('fetch-data-url', async () => (await fetch('data:text/plain,a', { signal })).text())
add('fetch-blob-url', async () => {
  const url = URL.createObjectURL(new Blob(['a']))
  await (await fetch(url, { signal })).text()
  URL.revokeObjectURL(url)
})
add('fetch-file-url', async () => (await fetch(`file://${process.cwd()}/signal.txt`, { signal })).text())
add('request-unused', () => void new Request(server.url, { signal }))
add('request-signal-accessed', () => void new Request(server.url, { signal }).signal)
add('request-clone', () => void new Request(server.url, { signal }).clone().signal)
add('request-from-request', () => void new Request(new Request(server.url, { signal })).signal)
add('request-fetch', async () => (await fetch(new Request(server.url, { signal }))).text())
add('request-fetch-override', async () =>
  (await fetch(new Request(server.url, { signal }), { signal: AbortSignal.timeout(300_000) })).text(),
)
add('spawn', () => Bun.spawn(['true'], { signal }).exited)
add('spawn-killed', async () => {
  const child = Bun.spawn(['sleep', '100'], { signal })
  child.kill()
  await child.exited
})
add('spawn-missing-command', () => expectError(() => Bun.spawn(['missing-command'], { signal })))
add('spawn-missing-folder', () => expectError(() => Bun.spawn(['true'], { signal, cwd: '/missing' })))
add('spawn-invalid-options', () => expectError(() => Bun.spawn(['true'], { signal, stdin: 'invalid' })))
add('spawn-sync', () => ignoreError(() => Bun.spawnSync(['true'], { signal })))
add('spawn-stdin-stream', () => Bun.spawn(['cat'], { signal, stdin: stream(), stdout: 'ignore' }).exited)
add('pipe-to', () => stream().pipeTo(new WritableStream(), { signal }))
add('pipe-to-failing', () =>
  expectError(() =>
    stream().pipeTo(
      new WritableStream({
        write() {
          throw new Error('expected')
        },
      }),
      { signal },
    ),
  ),
)
add('pipe-to-failing-source', () =>
  expectError(() =>
    new ReadableStream<any>({
      start(controller) {
        controller.error(new Error('expected'))
      },
    }).pipeTo(new WritableStream(), { signal }),
  ),
)
add('pipe-through', () => new Response(stream().pipeThrough(new TransformStream(), { signal })).text())
add('pipe-through-canceled', () => stream().pipeThrough(new TransformStream(), { signal }).cancel())
add('any', () => void AbortSignal.any([signal]))
const addAndRemoveListener = (target: AbortSignal) => {
  target.addEventListener('abort', noop)
  target.removeEventListener('abort', noop)
}
add('any-listener-removed', () => addAndRemoveListener(AbortSignal.any([signal, new AbortController().signal])))
add('any-nested-listener-removed', () => addAndRemoveListener(AbortSignal.any([AbortSignal.any([signal]), AbortSignal.timeout(300_000)])))
add('any-fetch', async () => (await fetch(server.url, { signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]) })).text())
add('any-spawn', () => Bun.spawn(['true'], { signal: AbortSignal.any([signal]) }).exited)
add('event-target-listener-removed', () => {
  signal.addEventListener('abort', noop, { once: true })
  signal.removeEventListener('abort', noop)
})
add('event-target-with-signal', () => {
  const target = new EventTarget()
  target.addEventListener('a', noop, { signal })
  target.dispatchEvent(new Event('a'))
})
add('event-target-with-signal-once', () => {
  const target = new EventTarget()
  target.addEventListener('a', noop, { signal, once: true })
  target.dispatchEvent(new Event('a'))
})
add('event-target-with-signal-removed', () => {
  const target = new EventTarget()
  target.addEventListener('a', noop, { signal })
  target.removeEventListener('a', noop)
})
add('read-file', () => readFile('signal.txt', { signal }))
add('read-file-missing', () => expectError(() => readFile('missing.txt', { signal })))
add('write-file', () => writeFile('signal-output.txt', large, { signal }))
add('write-file-missing', () => expectError(() => writeFile('missing/a.txt', large, { signal })))
