import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expectError, ignoreError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const text = 'x'.repeat(50_000)
let ffi: any
let jsc: any
let testing: any
// 64x64 pixels
let png: Uint8Array<ArrayBuffer>

const createPng = async (): Promise<Uint8Array<ArrayBuffer>> => {
  const { crc32, deflateSync } = await import('node:zlib')
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const result = Buffer.alloc(body.length + 8)
    result.writeUInt32BE(data.length)
    body.copy(result, 4)
    result.writeUInt32BE(crc32(body), body.length + 4)
    return result
  }
  const size = 64
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header.set([8, 2], 8)
  const pixels = deflateSync(Buffer.alloc((size * 3 + 1) * size))
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', pixels),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export const load = async () => {
  ffi = await import('bun:ffi')
  jsc = await import('bun:jsc')
  testing = await import('bun:test').catch(() => undefined)
  png = await createPng()
  await writeFile('image.png', png)
  await writeFile('worker-echo.ts', 'self.onmessage = ({ data }) => self.postMessage(data)')
  await writeFile('worker-receive.ts', "self.onmessage = () => self.postMessage('received')")
  await writeFile('worker-exit.ts', "self.postMessage('ready'); process.exit(0)")
  await writeFile('worker-throws.ts', "throw new Error('expected')")
  await writeFile('worker-server.ts', "Bun.serve({ port: 0, fetch: () => new Response() }); self.postMessage('ready')")
  await writeFile('worker-timer.ts', "setInterval(() => {}, 1000); self.postMessage('ready')")
  await writeFile('preload.ts', 'globalThis.preloaded = true')
  await writeFile('function.c', 'int add(int a, int b) { return a + b; }')
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown, extra: Partial<Scenario> = {}) => {
  scenarios[name] = { run, ...extra }
}

for (const algorithm of ['md5', 'sha1', 'sha256', 'sha512', 'blake2b256', 'sha3-256', 'ripemd160']) {
  add(`hasher-${algorithm}`, () => new Bun.CryptoHasher(algorithm).update(text).digest('hex'))
  add(`hasher-${algorithm}-unfinished`, () => void new Bun.CryptoHasher(algorithm).update(text))
  add(`hasher-${algorithm}-copy`, () => {
    const hasher = new Bun.CryptoHasher(algorithm).update(text)
    hasher.copy().update('a').digest()
    hasher.copy()
  })
  add(`hasher-${algorithm}-static`, () => Bun.CryptoHasher.hash(algorithm, text, 'base64'))
}
add('hasher-hmac', () => new Bun.CryptoHasher('sha256', 'key').update(text).digest())
add('hasher-hmac-unfinished', () => void new Bun.CryptoHasher('sha256', 'key').update(text))
add('hasher-hmac-copy', () => new Bun.CryptoHasher('sha256', 'key').update(text).copy())
add('hasher-invalid', () => expectError(() => new Bun.CryptoHasher('invalid')))
add('hasher-digest-twice', () => {
  const hasher = new Bun.CryptoHasher('sha256', 'key')
  hasher.digest()
  try {
    hasher.digest()
  } catch {}
})
add('hasher-classes', () => {
  for (const name of ['MD4', 'MD5', 'SHA1', 'SHA224', 'SHA256', 'SHA384', 'SHA512', 'SHA512_256']) {
    new Bun[name]().update(text).digest('hex')
    Bun[name].hash(text)
  }
  Bun.sha(text)
})
add('hash-functions', () => {
  for (const name of [
    'wyhash',
    'adler32',
    'crc32',
    'cityHash32',
    'cityHash64',
    'xxHash32',
    'xxHash64',
    'xxHash3',
    'murmur32v3',
    'murmur64v2',
    'rapidhash',
  ]) {
    Bun.hash[name](text)
  }
})
add('password-argon2', async () => {
  const hash = await Bun.password.hash('secret', { algorithm: 'argon2id', memoryCost: 64, timeCost: 1 })
  await Bun.password.verify('secret', hash)
})
add('password-bcrypt', async () => {
  const hash = await Bun.password.hash('secret', { algorithm: 'bcrypt', cost: 4 })
  await Bun.password.verify('wrong', hash)
})
add('password-sync', () => Bun.password.verifySync('a', Bun.password.hashSync('a', { algorithm: 'bcrypt', cost: 4 })))
add('password-invalid', () => expectError(() => Bun.password.verify('secret', '$argon2id$invalid')))
add('csrf', () => Bun.CSRF.verify(Bun.CSRF.generate('secret', { sessionId: 'a', expiresIn: 1000 }), { secret: 'secret', sessionId: 'a' }))
add('csrf-invalid', () => Bun.CSRF.verify('invalid', { secret: 'secret' }))

const images: Record<string, (image: any) => unknown> = {
  metadata: (image) => image.metadata(),
  'resize-webp': (image) => image.resize(32, 32).webp({ quality: 80 }).bytes(),
  'resize-jpeg': (image) => image.resize(32, 32, { fit: 'inside' }).jpeg({ quality: 80 }).blob(),
  'rotate-png': (image) => image.rotate(90).flip().flop().modulate({ brightness: 1.2 }).png({ palette: true }).buffer(),
  placeholder: (image) => image.placeholder(),
  'data-url': (image) => image.resize(8).dataurl(),
  write: (image) => image.resize(8).png().write('image-output.png'),
  'max-pixels': (image) => ignoreError(() => image.metadata()),
  unused: noop,
}
for (const [name, use] of Object.entries(images)) {
  const options = name === 'max-pixels' ? { maxPixels: 10 } : undefined
  add(`image-${name}`, () => use(new Bun.Image(png, options)))
  add(`image-file-${name}`, () => use(new Bun.Image(Bun.file('image.png'), options)))
}
add('image-invalid', () => expectError(() => new Bun.Image(new Uint8Array(100)).metadata()))
add('image-truncated', () => ignoreError(() => new Bun.Image(png.slice(0, 60)).resize(10).png().bytes()))
add('image-missing-file', () => expectError(() => new Bun.Image('missing.png').metadata()))

const html = `<!doctype html><!-- comment --><body><a href="/a">${'link '.repeat(100)}</a><p class="b">text</p></body>`
const rewriter = () =>
  new HTMLRewriter()
    .on('a[href]', {
      element(element: any) {
        element.setAttribute('href', `${element.getAttribute('href')}?a`)
        element.append('<b>b</b>', { html: true })
        for (const _ of element.attributes);
        element.onEndTag((tag: any) => tag.before('c'))
      },
      text(chunk: any) {
        if (chunk.lastInTextNode) chunk.after('d')
      },
      comments: noop,
    })
    .onDocument({ doctype: noop, comments: (comment: any) => comment.remove(), text: noop, end: (end: any) => end.append('e') })
const shared: { rewriter?: any } = {}
add('html-rewriter', () => rewriter().transform(new Response(html)).text())
add('html-rewriter-string', () => rewriter().transform(html))
add('html-rewriter-stream', () =>
  rewriter()
    .transform(new Response(new Blob([html]).stream()))
    .text(),
)
add('html-rewriter-file', async () => {
  await Bun.write('rewriter.html', html)
  await rewriter()
    .transform(new Response(Bun.file('rewriter.html')))
    .text()
})
add('html-rewriter-shared', () => (shared.rewriter ??= rewriter()).transform(new Response(html)).text())
add('html-rewriter-unread', () => void rewriter().transform(new Response(html)))
add('html-rewriter-unused', () => void rewriter())
add('html-rewriter-async', () =>
  new HTMLRewriter()
    .on('a', {
      async element(element: any) {
        await Bun.sleep(0)
        element.setInnerContent('a')
      },
    })
    .transform(new Response(html))
    .text(),
)
add('html-rewriter-throws', () =>
  ignoreError(() =>
    new HTMLRewriter()
      .on('a', {
        element() {
          throw new Error('expected')
        },
      })
      .transform(new Response(html))
      .text(),
  ),
)
add('html-rewriter-rejects', () =>
  ignoreError(() =>
    new HTMLRewriter()
      .on('a', {
        async element() {
          await Bun.sleep(0)
          throw new Error('expected')
        },
      })
      .transform(new Response(html))
      .text(),
  ),
)
add('html-rewriter-invalid-selector', () => expectError(() => new HTMLRewriter().on('a[', { element: noop })))
add('html-rewriter-failing-source', () =>
  ignoreError(() =>
    rewriter()
      .transform(
        new Response(
          new ReadableStream<any>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('<a href="a">'))
              controller.error(new Error('expected'))
            },
          }),
        ),
      )
      .text(),
  ),
)

add('ffi-callback', () => {
  const callback = new ffi.JSCallback((value: number) => value + 1, { args: ['i32'], returns: 'i32' })
  const call = new ffi.CFunction({ ptr: callback.ptr, args: ['i32'], returns: 'i32' })
  if (call(1) !== 2) throw new Error('Unexpected result')
  call.close?.()
  callback.close()
})
add('ffi-callback-threadsafe', () => new ffi.JSCallback(() => {}, { args: [], returns: 'void', threadsafe: true }).close())
add('ffi-dlopen', () => {
  const library = ffi.dlopen(process.platform === 'darwin' ? 'libSystem.dylib' : 'libc.so.6', {
    getpid: { args: [], returns: 'int' },
    strlen: { args: ['cstring'], returns: 'usize' },
  })
  library.symbols.getpid()
  library.symbols.strlen(Buffer.from('hello\0'))
  library.close()
})
add('ffi-dlopen-not-closed', () => void ffi.dlopen('libc.so.6', { getpid: { args: [], returns: 'int' } }).symbols.getpid())
add('ffi-dlopen-missing', () => expectError(() => ffi.dlopen('missing.so', { a: { args: [], returns: 'int' } })))
add('ffi-dlopen-missing-symbol', () => expectError(() => ffi.dlopen('libc.so.6', { missing_symbol: { args: [], returns: 'int' } })))
add('ffi-pointers', () => {
  const buffer = Buffer.from('hello\0')
  const pointer = ffi.ptr(buffer)
  new ffi.CString(pointer).toString()
  ffi.toBuffer(pointer, 0, 5)
  ffi.toArrayBuffer(pointer, 0, 5)
  ffi.read.u8(pointer, 0)
})
add('ffi-compile', () => {
  const library = ffi.cc({ source: join(process.cwd(), 'function.c'), symbols: { add: { args: ['int', 'int'], returns: 'int' } } })
  library.symbols.add(1, 2)
  library.close?.()
})
add('ffi-compile-invalid', async () => {
  await Bun.write('invalid.c', 'int add( {')
  await expectError(() => ffi.cc({ source: join(process.cwd(), 'invalid.c'), symbols: { add: { args: [], returns: 'int' } } }))
})
add('ffi-link-symbols', () => {
  const callback = new ffi.JSCallback(() => 1, { args: [], returns: 'i32' })
  const library = ffi.linkSymbols({ call: { ptr: callback.ptr, args: [], returns: 'i32' } })
  library.symbols.call()
  library.close()
  callback.close()
})

const worker = async (name: string, use: (current: any) => unknown, options?: any) => {
  const current: any = new Worker(join(process.cwd(), name), options)
  const closed = new Promise((resolve) => current.addEventListener('close', resolve))
  current.addEventListener('error', noop)
  await use(current)
  await closed
}
const message = (current: any) => new Promise((resolve) => current.addEventListener('message', resolve, { once: true }))
add('worker-terminate', () => worker('worker-echo.ts', (current) => current.terminate()))
add('worker-echo', () =>
  worker('worker-echo.ts', async (current) => {
    const received = message(current)
    current.postMessage({ text })
    await received
    current.terminate()
  }),
)
add('worker-smol-preload', () =>
  worker(
    'worker-echo.ts',
    async (current) => {
      const received = message(current)
      current.postMessage('a')
      await received
      current.terminate()
    },
    { smol: true, preload: [join(process.cwd(), 'preload.ts')], env: { A: 'b' }, argv: ['a'], name: 'worker' },
  ),
)
add('worker-exits', () => worker('worker-exit.ts', noop))
add('worker-throws', () => worker('worker-throws.ts', noop))
add('worker-missing', () => worker('worker-missing.ts', noop))
add('worker-server-terminated', () =>
  worker('worker-server.ts', async (current) => {
    await message(current)
    current.terminate()
  }),
)
add('worker-timer-terminated', () =>
  worker('worker-timer.ts', async (current) => {
    await message(current)
    current.terminate()
  }),
)
add('worker-blob', async () => {
  const url = URL.createObjectURL(new Blob(['self.onmessage = () => self.postMessage(1)'], { type: 'application/typescript' }))
  const current: any = new Worker(url)
  const closed = new Promise((resolve) => current.addEventListener('close', resolve))
  const received = message(current)
  current.postMessage(1)
  await received
  current.terminate()
  await closed
  URL.revokeObjectURL(url)
})
add('worker-transfer', () =>
  worker('worker-receive.ts', async (current) => {
    const received = message(current)
    const { port1, port2 } = new MessageChannel()
    const buffer = new ArrayBuffer(100_000)
    current.postMessage({ buffer, port1 }, [buffer, port1])
    await received
    port2.close()
    current.terminate()
  }),
)

add('cron', () => {
  const job = Bun.cron('0 0 1 1 *', () => job)
  job.unref()
  job.ref()
  job.stop()
})
add('cron-dispose', () => {
  using job = Bun.cron('0 0 1 1 *', noop, { tz: 'UTC' })
  void job
})
add('cron-invalid', () => expectError(() => Bun.cron('invalid', noop)))
add('sleep', () => Bun.sleep(0))
add('sleep-date', () => Bun.sleep(new Date(Date.now() + 1)))
add('jsc-serialize', () => jsc.deserialize(jsc.serialize({ a: new Map([[1, text]]), b: new Uint8Array(1000) })))
add('structured-clone-bun-types', () => {
  structuredClone(Bun.file('image.png'))
  structuredClone(new Blob([text]))
})
add('shadow-realm', () => new (globalThis as any).ShadowRealm().evaluate('1 + 1'))
add('error-capture', () => {
  const error = new Error('a', { cause: new AggregateError([new Error('b')]) })
  Bun.inspect(error)
  void error.stack
})
add('blob-image', () => new Blob([png]).slice(0, 10).arrayBuffer())
add('form-data-parse', () => {
  const form = new FormData()
  form.set('a', new Blob([text]), 'a.txt')
  return new Response(form).formData()
})
add('form-data-parse-invalid', () =>
  ignoreError(() => new Response('--a\r\ninvalid', { headers: { 'content-type': 'multipart/form-data; boundary=a' } }).formData()),
)

const skipWithoutMocks = { skip: () => (testing?.mock ? undefined : 'bun:test is not available outside of bun test') }
add('mock-function', () => testing.mock((value: number) => value)(1), skipWithoutMocks)
add(
  'mock-spy-restored',
  () => {
    const target = { method: () => 1 }
    const spy = testing.spyOn(target, 'method')
    target.method()
    spy.mockRestore()
  },
  skipWithoutMocks,
)
add(
  'mock-spy-shared-target-restored',
  () => {
    const spy = testing.spyOn(process, 'uptime').mockReturnValue(1)
    process.uptime()
    spy.mockRestore()
  },
  skipWithoutMocks,
)
