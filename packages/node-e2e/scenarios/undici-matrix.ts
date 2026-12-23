import http from 'node:http'
import type { Duplex } from 'node:stream'
import { createHash } from 'node:crypto'
import { ignoreError, listen, longLivedSignal, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}

// A minimal WebSocket server: it echoes small unmasked frames and can close or drop the connection.
const server = http.createServer((request, response) => {
  if (request.url === '/events') {
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    return void response.write('id: 1\nevent: hello\ndata: a\n\n')
  }
  if (request.url === '/events-end')
    return void response.writeHead(200, { 'content-type': 'text/event-stream' }).end('retry: 1\ndata: a\n\n')
  if (request.url === '/cookies') response.setHeader('set-cookie', ['a=b', 'c=d'])
  if (request.url === '/gzip') response.setHeader('content-encoding', 'gzip')
  if (request.url === '/cached') response.setHeader('cache-control', 'max-age=1000')
  response.end('hello')
})
server.on('upgrade', (request, socket: Duplex) => {
  socket.on('error', noop)
  if (request.url === '/reject') return void socket.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n')
  if (request.url === '/drop') return void socket.destroy()
  const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${accept}\r\n\r\n`)
  if (request.url === '/drop-open') return void setImmediate(() => socket.destroy())
  if (request.url === '/server-close') socket.write(Buffer.from([0x88, 2, 3, 232]))
  if (request.url === '/ping') socket.write(Buffer.from([0x89, 0]))
  if (request.url === '/invalid')
    return void socket
      .resume()
      .on('end', () => socket.end())
      .write(Buffer.from([0xff, 0xff, 0xff]))
  socket.on('data', (data: Buffer) => {
    const opcode = data[0] & 15
    if (opcode === 8) return void socket.end(Buffer.from([0x88, 2, 3, 232]))
    if (opcode === 1 || opcode === 2) socket.write(Buffer.from([0x80 | opcode, 1, 97]))
  })
})
let port = 0
let started: Promise<void> | undefined
const setup = () => (started ??= listen(server).then((value) => void (port = value)))
const add = (group: string, runs: Record<string, () => unknown>) => {
  for (const [name, run] of Object.entries(runs)) scenarios[`${group}-${name}`] = { setup, run }
}

const event = (target: EventTarget, name: string) => new Promise<any>((resolve) => target.addEventListener(name, resolve, { once: true }))
const connect = (path = '/') => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`)
  socket.addEventListener('error', noop)
  return socket
}
add('websocket', {
  close: async () => {
    const socket = connect()
    await event(socket, 'open')
    socket.close()
    await event(socket, 'close')
  },
  'send-text': async () => {
    const socket = connect()
    await event(socket, 'open')
    const message = event(socket, 'message')
    socket.send('a')
    await message
    socket.close(1000, 'done')
    await event(socket, 'close')
  },
  'send-blob': async () => {
    const socket = connect()
    await event(socket, 'open')
    const message = event(socket, 'message')
    socket.send(new Blob(['a']))
    await message
    socket.close()
    await event(socket, 'close')
  },
  'send-buffer-array-buffer': async () => {
    const socket = connect()
    socket.binaryType = 'arraybuffer'
    await event(socket, 'open')
    const message = event(socket, 'message')
    socket.send(new Uint8Array(10))
    await message
    socket.close()
    await event(socket, 'close')
  },
  'on-properties': async () => {
    const socket = connect('/ping')
    socket.onmessage = socket.onerror = noop
    await new Promise((resolve) => (socket.onopen = resolve))
    socket.close()
    await new Promise((resolve) => (socket.onclose = resolve))
  },
  'server-close': () => event(connect('/server-close'), 'close'),
  'server-drop': () => event(connect('/drop'), 'close'),
  'server-drop-open': () => event(connect('/drop-open'), 'close'),
  'server-reject': () => event(connect('/reject'), 'close'),
  'invalid-frame': () => event(connect('/invalid'), 'close'),
  'invalid-url': () => ignoreError(() => new WebSocket('invalid:')),
})
const EventSourceClass = (globalThis as any).EventSource
const events: Record<string, () => unknown> = {
  message: async () => {
    const source = new EventSourceClass(`http://127.0.0.1:${port}/events`)
    await event(source, 'hello')
    source.close()
  },
  'close-immediately': () => new EventSourceClass(`http://127.0.0.1:${port}/events`).close(),
  reconnect: async () => {
    const source = new EventSourceClass(`http://127.0.0.1:${port}/events-end`)
    await event(source, 'message')
    await event(source, 'message')
    source.close()
  },
  'wrong-content-type': async () => {
    const source = new EventSourceClass(`http://127.0.0.1:${port}/`)
    await event(source, 'error')
    source.close()
  },
}
for (const [name, run] of Object.entries(events)) {
  scenarios[`event-source-${name}`] = {
    setup,
    // Needs --experimental-eventsource, pass it with --node-arg.
    skip: () => (EventSourceClass ? undefined : 'EventSource is not enabled'),
    run,
  }
}

const get = (path: string, init: RequestInit = {}) => fetch(`http://127.0.0.1:${port}${path}`, init)
add('fetch', {
  cookies: async () => (await get('/cookies')).headers.getSetCookie(),
  'invalid-gzip': () => ignoreError(async () => (await get('/gzip')).text()),
  'invalid-url': () => ignoreError(() => fetch('http://[')),
  'invalid-method': () => ignoreError(() => get('/', { method: 'A B' })),
  'unknown-scheme': () => ignoreError(() => fetch('unknown:a')),
  'connect-refused': () => ignoreError(() => fetch('http://127.0.0.1:1', { signal: longLivedSignal })),
  'connect-refused-new-origin': () => ignoreError(() => fetch(`http://127.0.0.${2 + Math.floor(Math.random() * 250)}:1`)),
  integrity: () => ignoreError(async () => (await get('/', { integrity: 'sha256-AAAA' })).text()),
  'keepalive-false': async () => (await get('/', { keepalive: false, headers: { connection: 'close' } })).text(),
  'body-stream-error': () =>
    ignoreError(() =>
      get('/', {
        method: 'POST',
        body: new ReadableStream({ pull: (controller) => controller.error(new Error('stop')) }),
        duplex: 'half',
        signal: longLivedSignal,
      } as RequestInit),
    ),
  'body-stream-abort': async () => {
    const controller = new AbortController()
    const body = new ReadableStream({ pull: noop })
    const done = ignoreError(() => get('/', { method: 'POST', body, duplex: 'half', signal: controller.signal } as RequestInit))
    controller.abort()
    await done
  },
  'request-shared-signal-any': async () =>
    (await get('/', { signal: AbortSignal.any([longLivedSignal, AbortSignal.timeout(300_000)]) })).text(),
  'response-body-used-error': async () => {
    const response = await get('/')
    await response.text()
    await ignoreError(() => response.text())
  },
  'response-clone-unread': async () => {
    const response = await get('/')
    response.clone()
    await response.text()
  },
  'multipart-parse': async () => {
    const body = new FormData()
    body.append('file', new File(['content'], 'a.txt'))
    await new Response(body).formData()
  },
  'multipart-invalid': () =>
    ignoreError(() => new Response('invalid', { headers: { 'content-type': 'multipart/form-data; boundary=a' } }).formData()),
  'form-data-operations': () => {
    const data = new FormData()
    data.append('a', 'b')
    data.append('a', 'c')
    data.set('a', 'd')
    data.delete('a')
    return [...data]
  },
  'response-stream-constructor': () => new Response(new ReadableStream()).body!.cancel(),
  'object-url': async () => {
    const url = URL.createObjectURL(new Blob(['a']))
    await (await fetch(url, { signal: longLivedSignal })).text()
    URL.revokeObjectURL(url)
  },
})
