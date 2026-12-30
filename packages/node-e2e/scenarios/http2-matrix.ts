import http2 from 'node:http2'
import { cert, key } from '../src/certificate.ts'
import { listen, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

const { constants } = http2

const respond = (stream: http2.ServerHttp2Stream, path: string) => {
  stream.on('error', noop)
  if (path === '/hang') return
  if (path === '/server-reset') return stream.close(constants.NGHTTP2_INTERNAL_ERROR)
  if (path === '/server-session-destroy') return stream.session!.destroy()
  if (path === '/server-goaway') return stream.session!.close()
  stream.respond({ ':status': 200 }, { waitForTrailers: path === '/trailers' })
  if (path === '/partial') return void stream.write('partial')
  if (path === '/trailers') stream.on('wantTrailers', () => stream.sendTrailers({ 'x-trailer': 'a' }))
  if (path === '/large') return void stream.end('x'.repeat(200_000))
  stream.end('ok')
}

type Request = http2.ClientHttp2Stream
type Session = http2.ClientHttp2Session

const endings: Record<
  string,
  { path?: string; options?: http2.ClientSessionRequestOptions; run: (request: Request, session: Session) => Promise<void> }
> = {
  complete: { run: (request) => waitForClose(request.resume()) },
  'large-body': { path: '/large', run: (request) => waitForClose(request.resume()) },
  trailers: { path: '/trailers', run: (request) => waitForClose(request.resume()) },
  'long-lived-signal': { options: { signal: longLivedSignal }, run: (request) => waitForClose(request.resume()) },
  'client-reset': {
    path: '/partial',
    run: async (request) => {
      await nextEvent(request, 'response')
      request.close(constants.NGHTTP2_CANCEL)
      await waitForClose(request)
    },
  },
  'client-stream-destroy': {
    path: '/partial',
    options: { signal: longLivedSignal },
    run: async (request) => {
      await nextEvent(request, 'response')
      request.destroy(new Error('stop'))
      await waitForClose(request)
    },
  },
  'client-session-destroy': {
    path: '/partial',
    options: { signal: longLivedSignal },
    run: async (request, session) => {
      await nextEvent(request, 'response')
      session.destroy()
      await waitForClose(request)
    },
  },
  'client-session-destroy-before-response': {
    path: '/hang',
    run: async (request, session) => {
      await nextEvent(request, 'ready')
      session.destroy()
      await waitForClose(request)
    },
  },
  'client-session-close-pending': {
    run: async (request, session) => {
      session.close()
      await waitForClose(request.resume())
    },
  },
  'server-reset': { path: '/server-reset', run: (request) => waitForClose(request) },
  'server-session-destroy': { path: '/server-session-destroy', run: (request) => waitForClose(request) },
  'server-goaway': {
    path: '/server-goaway',
    run: async (request, session) => {
      await nextEvent(session, 'goaway')
      request.destroy()
      await waitForClose(request)
    },
  },
}

export const scenarios: Record<string, Scenario> = {}

for (const secure of [false, true]) {
  for (const timeout of ['none', 'stream', 'session', 'server']) {
    for (const [ending, { options, path = '/', run }] of Object.entries(endings)) {
      let server: http2.Http2Server
      let url = ''
      scenarios[`${secure ? 'secure' : 'plain'}-timeout-${timeout}-${ending}`] = {
        async setup() {
          server = secure ? http2.createSecureServer({ cert, key }) : http2.createServer()
          server.on('sessionError', noop)
          server.on('session', (session) => {
            session.on('error', noop)
            if (timeout === 'server') session.setTimeout(300_000)
          })
          server.on('stream', (stream: http2.ServerHttp2Stream, headers) => {
            if (timeout === 'server') stream.setTimeout(300_000)
            respond(stream, headers[':path']!)
          })
          url = `${secure ? 'https' : 'http'}://127.0.0.1:${await listen(server)}`
        },
        async run() {
          const session = http2.connect(url, { ca: cert })
          session.on('error', noop)
          if (timeout === 'session') session.setTimeout(300_000)
          const request = session.request({ ':path': path }, options)
          request.on('error', noop)
          if (timeout === 'stream') request.setTimeout(300_000)
          await run(request, session)
          if (!session.closed) session.close()
          if (!session.destroyed) await waitForClose(session)
        },
        teardown() {
          server.close()
        },
      }
    }
  }
}

// The compatibility API: request and response objects like node:http.
const compat: Record<string, (request: http2.Http2ServerRequest, response: http2.Http2ServerResponse) => void> = {
  end: (request, response) => response.end('ok'),
  'write-head-early-hints': (request, response) => {
    response.writeEarlyHints({ link: '</style.css>; rel=preload' })
    response.writeHead(200, { a: 'b' }).end('ok')
  },
  'request-pipe': (request, response) => void request.pipe(response),
  'set-timeout': (request, response) => {
    request.setTimeout(300_000)
    response.setTimeout(300_000)
    response.end('ok')
  },
  destroy: (request, response) => response.stream.destroy(),
  'create-push-response': (request, response) =>
    response.createPushResponse({ ':path': '/pushed' }, (error, pushed) => {
      pushed?.end('pushed')
      response.end('ok')
    }),
}
for (const [name, handler] of Object.entries(compat)) {
  let server: http2.Http2Server
  let session: Session
  scenarios[`compat-${name}`] = {
    async setup() {
      server = http2.createServer((request, response) => {
        request.on('error', noop)
        response.on('error', noop)
        handler(request, response)
      })
      session = http2.connect(`http://127.0.0.1:${await listen(server)}`)
      session.on('stream', (stream) => stream.on('error', noop).resume())
    },
    async run() {
      const request = session.request({ ':path': '/', ':method': 'POST' })
      request.on('error', noop)
      request.end('hello')
      await waitForClose(request.resume())
    },
    teardown() {
      session.destroy()
      server.close()
    },
  }
}

const sharedSession = (run: (session: Session) => Promise<unknown>): Scenario => {
  let server: http2.Http2Server
  let session: Session
  return {
    async setup() {
      server = http2.createServer((request, response) => response.end('ok'))
      session = http2.connect(`http://127.0.0.1:${await listen(server)}`)
    },
    run: () => run(session),
    teardown() {
      session.destroy()
      server.close()
    },
  }
}
scenarios['session-ping'] = sharedSession((session) => new Promise((resolve) => session.ping(resolve)))
scenarios['session-settings'] = sharedSession(
  (session) => new Promise<void>((resolve) => session.settings({ initialWindowSize: 65_535 }, () => resolve())),
)
scenarios['session-ref-unref'] = sharedSession(async (session) => {
  session.unref()
  session.ref()
})
scenarios['session-timeout-reset'] = sharedSession(async (session) => {
  const listener = () => {}
  session.setTimeout(300_000, listener)
  session.setTimeout(0, listener)
})
scenarios['packed-settings'] = {
  run: () => http2.getUnpackedSettings(http2.getPackedSettings({ enablePush: false })),
}
