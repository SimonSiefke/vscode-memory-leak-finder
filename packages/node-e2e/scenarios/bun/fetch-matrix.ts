import { writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { cert, key } from '../../src/certificate.ts'
import { expectError, ignoreError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = 'x'.repeat(200_000)
const tls = { rejectUnauthorized: false }
let server: any
let tlsServer: any
let proxy: any
let s3: any
let session: any

const respond = async (request: Request): Promise<Response> => {
  const { pathname } = new URL(request.url)
  if (pathname === '/large') return new Response(large)
  if (pathname === '/gzip') return new Response(gzipSync(large), { headers: { 'content-encoding': 'gzip' } })
  if (pathname === '/zstd') return new Response(Bun.zstdCompressSync(large), { headers: { 'content-encoding': 'zstd' } })
  if (pathname === '/deflate') return new Response(Bun.deflateSync(large), { headers: { 'content-encoding': 'deflate' } })
  if (pathname === '/gzip-invalid') return new Response(large, { headers: { 'content-encoding': 'gzip' } })
  if (pathname === '/redirect') return Response.redirect('/text', 302)
  if (pathname === '/redirect-loop') return Response.redirect('/redirect-loop', 302)
  if (pathname === '/redirect-invalid') return new Response(null, { status: 302, headers: { location: 'http://' } })
  if (pathname === '/json') return Response.json({ a: 1 })
  if (pathname === '/empty') return new Response(null, { status: 204 })
  if (pathname === '/echo') return new Response(request.body)
  if (pathname === '/early') return new Response('early')
  if (pathname === '/cookies') return new Response('ok', { headers: { 'set-cookie': 'a=b' } })
  if (pathname === '/form') {
    const form = new FormData()
    form.set('file', new Blob([large]), 'a.txt')
    return new Response(form)
  }
  if (pathname === '/events') {
    return new Response(
      async function* () {
        for (let index = 0; index < 5; index++) {
          yield `data: ${index}\n\n`
          await Bun.sleep(0)
        }
      } as any,
      { headers: { 'content-type': 'text/event-stream' } },
    )
  }
  return new Response('ok')
}

// Forwards CONNECT requests and plain proxy requests.
const createProxy = () =>
  Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      open(client: any) {
        client.data = { buffered: [] }
      },
      async data(client: any, data: Buffer) {
        if (client.data.target) return void client.data.target.write(data)
        if (client.data.connecting) return void client.data.buffered.push(Buffer.from(data))
        const head = data.toString('latin1')
        if (head.includes('/proxy-denied') || head.includes('proxy-authorization: Basic ZGVuaWVk')) {
          return void client.end('HTTP/1.1 407 Proxy Authentication Required\r\ncontent-length: 0\r\nconnection: close\r\n\r\n')
        }
        client.data.connecting = true
        const isConnect = head.startsWith('CONNECT')
        const first = Buffer.from(data)
        const target = await Bun.connect({
          hostname: '127.0.0.1',
          port: isConnect ? tlsServer.port : server.port,
          socket: { data: (_: any, chunk: Buffer) => void client.write(chunk), close: () => client.end(), error: noop },
        })
        client.data.target = target
        if (isConnect) client.write('HTTP/1.1 200 Connection established\r\n\r\n')
        else target.write(first)
        for (const chunk of client.data.buffered) target.write(chunk)
      },
      close(client: any) {
        client.data.target?.end()
      },
      error: noop,
    },
  })

export const load = async () => {
  const options = { port: 0, hostname: '127.0.0.1', idleTimeout: 0, fetch: respond }
  server = Bun.serve(options)
  tlsServer = Bun.serve({ ...options, tls: { cert, key } })
  proxy = createProxy()
  session = new Bun.FetchSession({ tls })
  await writeFile('fetch.txt', large)
  s3 = Bun.serve({
    ...options,
    async fetch(request: Request) {
      const url = new URL(request.url)
      if (url.pathname.includes('missing')) {
        return new Response('<Error><Code>NoSuchKey</Code><Message>missing</Message></Error>', { status: 404 })
      }
      if (request.method === 'POST' && url.searchParams.has('uploads')) {
        return new Response('<InitiateMultipartUploadResult><UploadId>1</UploadId></InitiateMultipartUploadResult>')
      }
      if (request.method === 'POST') {
        await request.text()
        return new Response('<CompleteMultipartUploadResult><ETag>"a"</ETag></CompleteMultipartUploadResult>')
      }
      if (request.method === 'PUT') {
        await request.arrayBuffer()
        return new Response(null, { headers: { etag: '"a"' } })
      }
      if (request.method === 'DELETE') return new Response(null, { status: 204 })
      if (url.searchParams.has('list-type')) {
        return new Response(
          '<ListBucketResult><Name>bucket</Name><KeyCount>1</KeyCount><Contents><Key>a</Key><Size>1</Size></Contents></ListBucketResult>',
        )
      }
      return new Response(large, { headers: { etag: '"a"', 'content-type': 'text/plain' } })
    },
  })
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
const get = (path: string, init?: any) => fetch(new URL(path, server.url), init)
const getSecure = (path: string, init?: any) => fetch(new URL(path, tlsServer.url), { tls, ...init } as any)

for (const [name, start] of Object.entries({ http: get, https: getSecure })) {
  for (const path of ['text', 'large', 'gzip', 'zstd', 'deflate', 'redirect', 'empty', 'cookies', 'events']) {
    add(`${name}-${path}`, async () => (await start(`/${path}`)).text())
  }
  add(`${name}-form`, async () => (await start('/form')).formData())
  add(`${name}-json`, async () => (await start('/json')).json())
  add(`${name}-no-keepalive`, async () => (await start('/large', { keepalive: false })).text())
  add(`${name}-body-unread-small`, () => start('/text'))
  add(`${name}-body-unread-large`, () => start('/large'))
  add(`${name}-body-unread-gzip`, () => start('/gzip'))
  add(`${name}-body-canceled`, async () => (await start('/large')).body!.cancel())
  add(`${name}-body-break`, async () => {
    for await (const _ of (await start('/large')).body!) break
  })
  add(`${name}-body-reader-released`, async () => {
    const reader = (await start('/large')).body!.getReader()
    await reader.read()
    reader.releaseLock()
  })
  add(`${name}-body-accessed-unread`, async () => void (await start('/large')).body)
  add(`${name}-clone`, async () => {
    const response = await start('/large')
    await Promise.all([response.clone().text(), response.text()])
  })
  add(`${name}-clone-unread`, async () => {
    const response = await start('/large')
    response.clone()
    await response.text()
  })
  add(`${name}-invalid-gzip`, () => expectError(async () => (await start('/gzip-invalid')).text()))
  add(`${name}-invalid-json`, () => expectError(async () => (await start('/large')).json()))
  add(`${name}-redirect-loop`, () => expectError(() => start('/redirect-loop')))
  add(`${name}-redirect-error`, () => expectError(() => start('/redirect', { redirect: 'error' })))
  add(`${name}-redirect-manual`, () => start('/redirect', { redirect: 'manual' }))
  add(`${name}-redirect-invalid`, () => ignoreError(() => start('/redirect-invalid')))
  add(`${name}-sse-break`, async () => {
    for await (const _ of (await start('/events')).body!) break
  })
  const bodies: Record<string, () => any> = {
    string: () => large,
    bytes: () => new Uint8Array(200_000),
    blob: () => new Blob([large]),
    file: () => Bun.file('fetch.txt'),
    'url-search-params': () => new URLSearchParams({ a: large }),
    form: () => {
      const form = new FormData()
      form.set('a', Bun.file('fetch.txt'))
      return form
    },
    stream: () => new Blob([large]).stream(),
    generator: () =>
      async function* () {
        yield 'a'
        await Bun.sleep(0)
        yield 'b'
      },
    'missing-file': () => Bun.file('missing.txt'),
    'stream-error': () =>
      new ReadableStream<any>({
        start(controller) {
          controller.enqueue(new Uint8Array(1))
          setTimeout(() => controller.error(new Error('expected')), 1)
        },
      }),
  }
  for (const [body, create] of Object.entries(bodies)) {
    add(`${name}-post-${body}`, () => ignoreError(async () => (await start('/echo', { method: 'POST', body: create() })).text()))
    add(`${name}-post-${body}-answered-early`, () =>
      ignoreError(async () => (await start('/early', { method: 'POST', body: create() })).text()),
    )
  }
  add(`${name}-post-pending-stream-answered-early`, () =>
    ignoreError(async () => (await start('/early', { method: 'POST', body: new ReadableStream<any>({ pull: noop }) })).text()),
  )
}

add('tls-rejected', () => expectError(() => fetch(new URL('/text', tlsServer.url), { keepalive: false } as any)))
add('tls-check-server-identity', async () => {
  const response = await fetch(new URL('/text', tlsServer.url), {
    tls: { ca: cert, checkServerIdentity: noop },
  } as any).catch(noop)
  await response?.text()
})
add('tls-unique-ca', async () => {
  const response = await fetch(new URL('/text', tlsServer.url), {
    keepalive: false,
    tls: { ca: [cert, `${cert}\n`], cert, key, rejectUnauthorized: false },
  } as any)
  await response.text()
})
add('tls-invalid-options', () => expectError(() => fetch(new URL('/text', tlsServer.url), { tls: { cert: 'a', key: 'b' } } as any)))
add('tls-to-plain-server', () => expectError(() => fetch(`https://127.0.0.1:${server.port}/`, { tls } as any)))
add('refused', () => expectError(() => fetch('http://127.0.0.1:1')))
add('refused-post-stream', () =>
  expectError(() => fetch('http://127.0.0.1:1', { method: 'POST', body: new ReadableStream<any>({ pull: noop }) })),
)
add('refused-post-file', () => expectError(() => fetch('http://127.0.0.1:1', { method: 'POST', body: Bun.file('fetch.txt') })))
add('refused-unix', () => expectError(() => fetch('http://localhost/', { unix: 'missing.sock' } as any)))
add('unresolvable', () => expectError(() => fetch('http://invalid.invalid')))
add('invalid-url', () => expectError(() => fetch('http://')))
add('invalid-header', () => expectError(() => get('/text', { headers: { 'a\n': 'b' } })))
add('preconnect', () => (fetch as any).preconnect(server.url.href))
add('data-url', async () => (await fetch(`data:text/plain;base64,${btoa(large)}`)).text())
add('file-url', async () => (await fetch(`file://${process.cwd()}/fetch.txt`)).text())
add('file-url-missing', () => ignoreError(async () => (await fetch(`file://${process.cwd()}/missing.txt`)).text()))
add('blob-url', async () => {
  const url = URL.createObjectURL(new Blob([large]))
  await (await fetch(url)).text()
  URL.revokeObjectURL(url)
})
add('blob-url-file', async () => {
  const url = URL.createObjectURL(Bun.file('fetch.txt'))
  await (await fetch(url)).text()
  URL.revokeObjectURL(url)
})
add('request-object', async () => {
  const request = new Request(new URL('/echo', server.url), { method: 'POST', body: large })
  await (await fetch(request.clone())).text()
  await (await fetch(request)).text()
})
add('verbose-options', async () => (await get('/text', { decompress: false, timeout: false, verbose: false })).text())

add('proxy-http', async () => (await get('/text', { proxy: `http://127.0.0.1:${proxy.port}` })).text())
add('proxy-https', async () => (await getSecure('/text', { proxy: `http://127.0.0.1:${proxy.port}` })).text())
add('proxy-https-no-keepalive', async () =>
  (await getSecure('/large', { keepalive: false, proxy: `http://127.0.0.1:${proxy.port}` })).text(),
)
add('proxy-headers', async () => {
  const response = await getSecure('/text', { proxy: { url: `http://127.0.0.1:${proxy.port}`, headers: { 'x-a': 'b' } } })
  await response.text()
})
add('proxy-denied', () => ignoreError(() => getSecure('/text', { proxy: `http://denied:@127.0.0.1:${proxy.port}` })))
add('proxy-refused', () => expectError(() => getSecure('/text', { proxy: 'http://127.0.0.1:1' })))
add('proxy-abort', async () => {
  const controller = new AbortController()
  const pending = getSecure('/large', { signal: controller.signal, proxy: `http://127.0.0.1:${proxy.port}` })
  controller.abort()
  await ignoreError(() => pending)
})

add('session-shared', async () => (await session.fetch(new URL('/text', tlsServer.url))).text())
add('session-create-close', async () => {
  const current = new Bun.FetchSession({ tls })
  await (await current.fetch(new URL('/text', tlsServer.url))).text()
  current.close()
})
add('session-create-not-closed', async () => {
  const current = new Bun.FetchSession({ tls, keepAlive: false })
  await (await current.fetch(new URL('/text', tlsServer.url))).text()
})
add('session-unused', () => new Bun.FetchSession({ tls }).close())
add('session-invalid', () => expectError(() => new Bun.FetchSession({ proxy: 1 })))

const createClient = (): any =>
  new Bun.S3Client({ accessKeyId: 'a', secretAccessKey: 'b', bucket: 'bucket', endpoint: `http://127.0.0.1:${s3.port}`, retry: 0 })
const objects: Record<string, (client: any) => unknown> = {
  text: (client) => client.file('a').text(),
  bytes: (client) => client.file('a').bytes(),
  'json-invalid': (client) => expectError(() => client.file('a').json()),
  slice: (client) => client.file('a').slice(0, 10).text(),
  stream: async (client) => {
    for await (const _ of client.file('a').stream());
  },
  'stream-canceled': async (client) => {
    const reader = client.file('a').stream().getReader()
    await reader.read()
    await reader.cancel()
  },
  'stream-unused': (client) => void client.file('a').stream(),
  write: (client) => client.write('a', large),
  'write-blob': (client) => client.file('a').write(new Blob([large])),
  'write-response': (client) => client.file('a').write(new Response(large)),
  'write-stream': (client) => client.file('a').write(new Response(new Blob([large]).stream())),
  writer: async (client) => {
    const writer = client.file('a').writer()
    writer.write(large)
    await writer.end()
  },
  'writer-multipart': async (client) => {
    const writer = client.file('a').writer({ partSize: 5 * 1024 * 1024, queueSize: 2 })
    writer.write(new Uint8Array(6 * 1024 * 1024))
    await writer.end()
  },
  stat: (client) => client.stat('a'),
  exists: (client) => client.exists('a'),
  delete: (client) => client.delete('a'),
  list: (client) => client.list({ prefix: 'a' }),
  presign: (client) => client.presign('a', { expiresIn: 100, method: 'PUT' }),
  'missing-text': (client) => expectError(() => client.file('missing').text()),
  'missing-stat': (client) => expectError(() => client.stat('missing')),
  'missing-exists': (client) => client.exists('missing'),
  'missing-write': (client) => expectError(() => client.write('missing', large)),
  'missing-stream': (client) =>
    expectError(async () => {
      for await (const _ of client.file('missing').stream());
    }),
  'missing-writer': (client) =>
    expectError(async () => {
      const writer = client.file('missing').writer()
      writer.write('a')
      await writer.end()
    }),
}
for (const [name, run] of Object.entries(objects)) add(`s3-${name}`, () => run(createClient()))
add('s3-refused', () =>
  expectError(() =>
    new Bun.S3Client({ accessKeyId: 'a', secretAccessKey: 'b', bucket: 'c', endpoint: 'http://127.0.0.1:1', retry: 0 }).file('a').text(),
  ),
)
add('s3-no-credentials', () => expectError(() => new Bun.S3Client({ accessKeyId: '', secretAccessKey: '' }).presign('a')))
