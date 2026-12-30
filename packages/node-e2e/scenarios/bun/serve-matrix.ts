import { writeFile } from 'node:fs/promises'
import net from 'node:net'
import { cert, key } from '../../src/certificate.ts'
import { expectError, ignoreError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = 'x'.repeat(200_000)
let server: any
let tlsServer: any
let http2Server: any
let aborted: () => void = noop
let received: () => void = noop

const chunks = (count: number, chunk = 'chunk') => {
  let sent = 0
  return new ReadableStream<any>({
    pull(controller) {
      if (sent++ === count) controller.close()
      else controller.enqueue(new TextEncoder().encode(chunk))
    },
  })
}

const routes = {
  '/static': () => new Response('static'),
  '/params/:id': (request: any) => Response.json({ id: request.params.id }),
  '/method': { GET: () => new Response('get'), POST: async (request: Request) => new Response(await request.text()) },
  '/wildcard/*': (request: Request) => new Response(new URL(request.url).pathname),
}

const handlers: Record<string, (request: any, server: any) => unknown> = {
  text: () => new Response('ok'),
  async: async () => {
    await Bun.sleep(0)
    return new Response('ok')
  },
  large: () => new Response(large),
  json: () => Response.json({ a: [1, 2, 3] }),
  blob: () => new Response(new Blob([large])),
  bytes: () => new Response(new TextEncoder().encode(large)),
  'form-data': () => {
    const form = new FormData()
    form.set('a', 'b')
    form.set('file', new Blob(['c']), 'c.txt')
    return new Response(form)
  },
  file: () => new Response(Bun.file('served.txt')),
  'file-slice': () => new Response(Bun.file('served.txt').slice(10, 1000)),
  'file-missing': () => new Response(Bun.file('missing-served.txt')),
  stream: () => new Response(chunks(5)),
  'stream-async': () =>
    new Response(
      new ReadableStream<any>({
        async start(controller) {
          for (let index = 0; index < 3; index++) {
            await Bun.sleep(0)
            controller.enqueue('chunk')
          }
          controller.close()
        },
      }),
    ),
  'stream-direct': () =>
    new Response(
      new ReadableStream<any>({
        type: 'direct',
        async pull(controller: any) {
          controller.write('a')
          await controller.flush()
          controller.write('b')
          controller.close()
        },
      } as any),
    ),
  'stream-direct-late': () =>
    new Response(
      new ReadableStream<any>({
        type: 'direct',
        async pull(controller: any) {
          await Bun.sleep(1)
          controller.write('a')
          controller.end()
        },
      } as any),
    ),
  'stream-generator': () =>
    new Response(async function* () {
      yield 'a'
      await Bun.sleep(0)
      yield 'b'
    } as any),
  'stream-error': () =>
    new Response(
      new ReadableStream<any>({
        start(controller) {
          controller.enqueue('a')
          setTimeout(() => controller.error(new Error('expected')), 1)
        },
      }),
    ),
  'stream-transform': () => new Response(chunks(5).pipeThrough(new CompressionStream('gzip'))),
  throws: () => {
    throw new Error('expected')
  },
  rejects: async () => {
    await Bun.sleep(0)
    throw new Error('expected')
  },
  'no-response': () => undefined,
  redirect: () => Response.redirect('/text', 302),
  'echo-text': async (request) => new Response(await request.text()),
  'echo-json': async (request) => Response.json(await request.json()),
  'echo-form': async (request) => new Response(await request.formData()),
  'echo-stream': (request) => new Response(request.body),
  'echo-clone': async (request) => {
    const clone = request.clone()
    await clone.text()
    return new Response(await request.text())
  },
  'echo-blob': async (request) => new Response(await request.blob()),
  'body-unread': () => new Response('ok'),
  'body-cancel': async (request) => {
    await request.body?.cancel()
    return new Response('ok')
  },
  'body-partly-read': async (request) => {
    const reader = request.body.getReader()
    await reader.read()
    await reader.cancel()
    return new Response('ok')
  },
  signal: (request) => {
    request.signal.addEventListener('abort', noop)
    return new Response('ok')
  },
  'signal-any': (request) => {
    AbortSignal.any([request.signal]).addEventListener('abort', noop)
    return new Response('ok')
  },
  'signal-listener-uses-request': (request) => {
    request.signal.addEventListener('abort', () => request.url)
    return new Response('ok')
  },
  cookies: (request) => {
    request.cookies.get('a')
    request.cookies.set('b', 'c')
    request.cookies.delete('a')
    return new Response('ok')
  },
  'request-ip': (request, current) => Response.json(current.requestIP(request)),
  timeout: (request, current) => {
    current.timeout(request, 100)
    return new Response('ok')
  },
  'clone-response': () => {
    const response = new Response(chunks(3))
    const clone = response.clone()
    void clone.text()
    return response
  },
  headers: (request) => new Response('ok', { headers: request.headers }),
}

const hanging: Record<string, (request: any) => unknown> = {
  hang: (request) =>
    new Promise((resolve) => {
      request.signal.addEventListener('abort', () => {
        resolve(new Response('late'))
        aborted()
      })
    }),
  'hang-stream': () =>
    new Response(
      new ReadableStream<any>({
        start(controller) {
          controller.enqueue('a')
        },
        cancel() {
          aborted()
        },
      }),
    ),
  'hang-stream-pull': () =>
    new Response(
      new ReadableStream<any>({
        async pull(controller) {
          await Bun.sleep(1)
          controller.enqueue('a')
        },
        cancel() {
          aborted()
        },
      }),
    ),
  'hang-stream-direct': (request) =>
    new Response(
      new ReadableStream<any>({
        type: 'direct',
        async pull(controller: any) {
          controller.write('a')
          await controller.flush()
          await new Promise<void>((resolve) => request.signal.addEventListener('abort', () => resolve()))
          aborted()
        },
      } as any),
    ),
  'hang-stream-generator': (request) =>
    new Response(async function* () {
      try {
        while (!request.signal.aborted) {
          yield 'a'
          await Bun.sleep(1)
        }
      } finally {
        aborted()
      }
    } as any),
  'hang-body': async (request) => {
    try {
      await request.text()
    } catch {}
    aborted()
    return new Response('late')
  },
  'hang-body-stream': async (request) => {
    try {
      for await (const _ of request.body);
    } catch {}
    aborted()
    return new Response('late')
  },
}

const createOptions = () => ({
  port: 0,
  hostname: '127.0.0.1',
  idleTimeout: 0,
  routes,
  fetch: (request: Request, current: any) => {
    const name = new URL(request.url).pathname.slice(1)
    if (Object.hasOwn(hanging, name)) received()
    return (handlers[name] ?? hanging[name])(request, current)
  },
  error: () => new Response('error', { status: 500 }),
})

export const load = async () => {
  await writeFile('served.txt', large)
  server = Bun.serve(createOptions())
  tlsServer = Bun.serve({ ...createOptions(), tls: { cert, key } })
  http2Server = Bun.serve({ ...createOptions(), tls: { cert, key }, http2: true })
}

const tls = { rejectUnauthorized: false }

const request = async (current: any, path: string, init: any = {}) => {
  const response = await fetch(new URL(path, current.url), { ...init, tls })
  await response.arrayBuffer()
}

const getInit = (name: string): any => {
  if (name === 'echo-json') return { method: 'POST', body: JSON.stringify({ a: large }) }
  if (name === 'echo-form') {
    const body = new FormData()
    body.set('a', 'b')
    body.set('file', new Blob([large]), 'a.txt')
    return { method: 'POST', body }
  }
  if (name.startsWith('echo') || name.startsWith('body')) return { method: 'POST', body: large }
  if (name === 'cookies') return { headers: { cookie: 'a=b; c=d' } }
  return {}
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}

const protocols: Record<string, { server: () => any; init?: any }> = {
  http: { server: () => server },
  'http-close': { server: () => server, init: { keepalive: false } },
  https: { server: () => tlsServer },
  http2: { server: () => http2Server, init: { protocol: 'http2' } },
}

for (const [protocol, { init, server: getServer }] of Object.entries(protocols)) {
  for (const name of Object.keys(handlers)) {
    add(`${protocol}-${name}`, async () => {
      const current = getServer()
      const start = () => request(current, `/${name}`, { ...init, ...getInit(name) })
      await (name === 'stream-error' ? ignoreError(start) : start())
    })
  }
  for (const name of Object.keys(hanging)) {
    add(`${protocol}-client-abort-${name}`, async () => {
      const controller = new AbortController()
      const isBody = name.startsWith('hang-body')
      const done = new Promise<void>((resolve) => {
        aborted = resolve
      })
      const arrived = new Promise<void>((resolve) => {
        received = resolve
      })
      const body = isBody
        ? new ReadableStream<any>({
            start(streamController) {
              streamController.enqueue(new TextEncoder().encode('a'))
            },
          })
        : undefined
      const pending = fetch(new URL(`/${name}`, getServer().url), {
        ...init,
        tls,
        signal: controller.signal,
        ...(isBody && { method: 'POST', body }),
      } as any)
      if (name.startsWith('hang-stream')) {
        const response = await pending
        await response.body!.getReader().read()
        controller.abort()
      } else {
        pending.catch(noop)
        await arrived
        controller.abort()
        await ignoreError(() => pending)
      }
      await done
    })
  }
}

for (const path of ['/static', '/params/1', '/method', '/wildcard/a/b']) {
  add(`route${path.replaceAll('/', '-')}`, () => request(server, path))
}
add('route-method-post', () => request(server, '/method', { method: 'POST', body: large }))
add('head-request', () => request(server, '/large', { method: 'HEAD' }))
add('range-request', () => request(server, '/file', { headers: { range: 'bytes=0-10' } }))
add('server-fetch', async () => {
  const response = await server.fetch(new Request(new URL('/text', server.url)))
  await response.text()
})

const connect = async (current: any) => {
  const socket = net.connect(current.port, '127.0.0.1')
  await new Promise((resolve) => socket.once('connect', resolve))
  return socket
}
const closed = (socket: net.Socket) => new Promise<void>((resolve) => socket.once('close', () => resolve()))

add('raw-invalid-request', async () => {
  const socket = await connect(server)
  socket.on('error', noop).resume().end('invalid\r\n\r\n')
  await closed(socket)
})
add('raw-partial-headers-destroyed', async () => {
  const socket = await connect(server)
  socket.on('error', noop).write('GET / HTTP/1.1\r\nhost: a\r\n')
  socket.destroy()
  await closed(socket)
})
add('raw-partial-body-destroyed', async () => {
  const socket = await connect(server)
  const done = new Promise<void>((resolve) => {
    aborted = resolve
  })
  socket.on('error', noop).write('POST /hang-body HTTP/1.1\r\nhost: a\r\ncontent-length: 100\r\n\r\nabc')
  await Bun.sleep(3)
  socket.destroy()
  await done
})
add('raw-pipelined-requests', async () => {
  const socket = await connect(server)
  socket.on('error', noop).resume()
  socket.write(
    'GET /text HTTP/1.1\r\nhost: a\r\n\r\nGET /async HTTP/1.1\r\nhost: a\r\n\r\nGET /text HTTP/1.1\r\nhost: a\r\nconnection: close\r\n\r\n',
  )
  await closed(socket)
})
add('raw-large-response-destroyed', async () => {
  const socket = await connect(server)
  socket.on('error', noop).write('GET /large HTTP/1.1\r\nhost: a\r\n\r\n')
  await new Promise((resolve) => socket.once('data', resolve))
  socket.destroy()
  await closed(socket)
})
add('raw-file-response-destroyed', async () => {
  const socket = await connect(server)
  socket.on('error', noop).write('GET /file HTTP/1.1\r\nhost: a\r\n\r\n')
  await new Promise((resolve) => socket.once('data', resolve))
  socket.destroy()
  await closed(socket)
})

const lifecycles: Record<string, (current: any) => unknown> = {
  unused: noop,
  'one-request': (current) => request(current, '/text', { keepalive: false }),
  'one-route': (current) => request(current, '/static', { keepalive: false }),
  reload: async (current) => {
    current.reload({ routes: { '/new': new Response('new') }, fetch: () => new Response('reloaded') })
    await request(current, '/new', { keepalive: false })
  },
  'ref-unref': (current) => {
    current.unref()
    current.ref()
  },
}
const stops: Record<string, (current: any) => unknown> = {
  stop: (current) => current.stop(),
  'stop-active': (current) => current.stop(true),
  dispose: (current) => current[Symbol.dispose](),
}
const variants: Record<string, () => any> = {
  http: createOptions,
  https: () => ({ ...createOptions(), tls: { cert, key } }),
  http2: () => ({ ...createOptions(), tls: { cert, key }, http2: true }),
  'static-routes': () => ({ ...createOptions(), routes: { ...routes, '/static': new Response(large) } }),
}
for (const [variant, getOptions] of Object.entries(variants)) {
  for (const [lifecycle, use] of Object.entries(lifecycles)) {
    for (const [ending, stop] of Object.entries(stops)) {
      add(`create-${variant}-${lifecycle}-${ending}`, async () => {
        const current = Bun.serve(getOptions())
        await use(current)
        await stop(current)
      })
    }
  }
}
add('create-stop-with-pending-request', async () => {
  const current = Bun.serve(createOptions())
  const pending = fetch(new URL('/hang', current.url)).catch(noop)
  await Bun.sleep(3)
  await current.stop(true)
  await pending
})
add('create-stop-with-pending-stream', async () => {
  const current = Bun.serve(createOptions())
  const response = await fetch(new URL('/hang-stream', current.url))
  const pending = response.text().catch(noop)
  await current.stop(true)
  await pending
})
add('create-unix', async () => {
  const { hostname, port, ...options } = createOptions()
  const current = Bun.serve({ ...options, unix: 'serve.sock' })
  await (await fetch('http://localhost/text', { unix: 'serve.sock', keepalive: false } as any)).text()
  await current.stop(true)
})
add('create-port-in-use', () => expectError(() => Bun.serve({ ...createOptions(), port: server.port })))
add('create-invalid-options', () => expectError(() => Bun.serve({ port: 0, fetch: 1 })))
add('create-invalid-certificate', () => expectError(() => Bun.serve({ ...createOptions(), tls: { cert: 'a', key: 'b' } })))
add('create-invalid-route', () => expectError(() => Bun.serve({ ...createOptions(), routes: { '/a': 1 } })))
add('create-reload-invalid', async () => {
  const current = Bun.serve(createOptions())
  await expectError(() => current.reload({ fetch: 1, routes: { '/a': 1 } }))
  await current.stop(true)
})
