import { mkdir, rm, writeFile } from 'node:fs/promises'
import { expectError } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = 'x'.repeat(300_000)

export const load = async () => {
  await writeFile('read.txt', large)
  await writeFile('read.json', JSON.stringify({ a: 1 }))
  await mkdir('glob/a/b', { recursive: true })
  for (const name of ['1.ts', 'a/2.ts', 'a/b/3.ts', 'a/b/4.js']) await writeFile(`glob/${name}`, 'a')
  await mkdir('pages/blog', { recursive: true })
  for (const name of ['index.tsx', 'about.tsx', 'blog/[slug].tsx', 'blog/[...rest].tsx'])
    await writeFile(`pages/${name}`, 'export default 1')
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}

for (const method of ['text', 'bytes', 'arrayBuffer', 'stat', 'exists']) {
  add(`read-${method}`, () => Bun.file('read.txt')[method]())
  add(`read-slice-${method}`, () => Bun.file('read.txt').slice(10, 5000)[method]())
  add(`missing-${method}`, async () => {
    if (method === 'exists') await Bun.file('missing').exists()
    else await expectError(() => Bun.file('missing')[method]())
  })
}
add('read-json', () => Bun.file('read.json').json())
add('read-json-invalid', () => expectError(() => Bun.file('read.txt').json()))
add('read-form-data-invalid', () => expectError(() => Bun.file('read.txt').formData()))
add('unused', () => void Bun.file('read.txt'))
add('from-url', () => Bun.file(new URL(`file://${process.cwd()}/read.txt`)).text())
add('from-descriptor', async () => {
  const { closeSync, openSync } = await import('node:fs')
  const descriptor = openSync('read.txt', 'r')
  await Bun.file(descriptor).text()
  closeSync(descriptor)
})
add('stream', async () => {
  for await (const _ of Bun.file('read.txt').stream());
})
add('stream-unused', () => void Bun.file('read.txt').stream())
add('stream-canceled-before-read', () => Bun.file('read.txt').stream().cancel())
add('stream-canceled', async () => {
  const reader = Bun.file('read.txt').stream().getReader()
  await reader.read()
  await reader.cancel()
})
add('stream-break', async () => {
  for await (const _ of Bun.file('read.txt').stream(1024)) break
})
add('stream-missing', () =>
  expectError(async () => {
    for await (const _ of Bun.file('missing').stream());
  }),
)
add('stream-tee', async () => {
  const [a, b] = Bun.file('read.txt').stream().tee()
  await Promise.all([new Response(a).text(), new Response(b).text()])
})
add('stream-text-decoder', async () => {
  for await (const _ of Bun.file('read.txt').stream().pipeThrough(new TextDecoderStream()));
})
add('response-from-file', () => new Response(Bun.file('read.txt')).text())
add('response-body-canceled', () => new Response(Bun.file('read.txt')).body!.cancel())

const sources: Record<string, () => any> = {
  string: () => large,
  bytes: () => new TextEncoder().encode(large),
  blob: () => new Blob([large]),
  file: () => Bun.file('read.txt'),
  'file-slice': () => Bun.file('read.txt').slice(0, 1000),
  response: () => new Response(large),
  'response-stream': () => new Response(Bun.file('read.txt').stream()),
  empty: () => '',
}
for (const [source, create] of Object.entries(sources)) {
  add(`write-${source}`, () => Bun.write(`write-${source}.txt`, create()))
  add(`write-${source}-new-folder`, async () => {
    await Bun.write(`folder-${source}/a/b.txt`, create())
    await rm(`folder-${source}`, { recursive: true })
  })
  add(`write-${source}-failing`, () => expectError(() => Bun.write('read.txt/not-a-folder', create())))
}
add('write-missing-file', () => expectError(() => Bun.write('out.txt', Bun.file('missing'))))
add('write-response-error', () =>
  expectError(() =>
    Bun.write(
      'out-error.txt',
      new Response(
        new ReadableStream<any>({
          start(controller) {
            controller.enqueue('a')
            controller.error(new Error('expected'))
          },
        }),
      ),
    ),
  ),
)
add('delete', async () => {
  await Bun.write('delete.txt', 'a')
  await Bun.file('delete.txt').delete()
})
add('delete-missing', () => expectError(() => Bun.file('missing').delete()))

add('writer', async () => {
  const writer = Bun.file('writer.txt').writer()
  writer.write(large)
  await writer.flush()
  writer.write('b')
  await writer.end()
})
add('writer-high-water-mark', async () => {
  const writer = Bun.file('writer-mark.txt').writer({ highWaterMark: 1024 * 1024 })
  for (let index = 0; index < 20; index++) writer.write('chunk')
  await writer.end()
})
add('writer-unused-end', () => Bun.file('writer-unused.txt').writer().end())
add('writer-end-with-error', () => ignore(() => Bun.file('writer-error.txt').writer().end(new Error('expected'))))
add('writer-missing-folder', () =>
  expectError(async () => {
    const writer = Bun.file('read.txt/not-a-folder').writer()
    writer.write('a')
    await writer.end()
  }),
)
const ignore = async (start: () => unknown) => {
  try {
    await start()
  } catch {}
}
add('mmap', () => {
  const data = Bun.mmap('read.txt')
  if (data.length !== large.length) throw new Error('Unexpected length')
})
add('mmap-missing', () => expectError(() => Bun.mmap('missing')))

add('glob-scan', async () => {
  for await (const _ of new Bun.Glob('**/*.ts').scan('glob'));
})
add('glob-scan-break', async () => {
  for await (const _ of new Bun.Glob('**/*.ts').scan('glob')) break
})
add('glob-scan-unused', () => void new Bun.Glob('**/*.ts').scan('glob'))
add('glob-scan-missing', () =>
  expectError(async () => {
    for await (const _ of new Bun.Glob('**/*.ts').scan({ cwd: 'missing-folder' }));
    throw new Error('done')
  }),
)
add('glob-scan-sync', () => [...new Bun.Glob('**/*.ts').scanSync({ cwd: 'glob', absolute: true, onlyFiles: false })])
add('glob-scan-sync-break', () => {
  for (const _ of new Bun.Glob('**/*.ts').scanSync('glob')) break
})
add('glob-match', () => new Bun.Glob('**/*.{ts,js}').match('a/b/c.ts'))
add('file-system-router', () => {
  const router = new Bun.FileSystemRouter({ dir: `${process.cwd()}/pages`, style: 'nextjs' })
  router.match('/blog/post?a=b')?.query
  router.match('/blog/a/b/c')?.params
  router.match('/missing')
  router.reload()
  router.match('/')?.filePath
})
add('file-system-router-missing', () => expectError(() => new Bun.FileSystemRouter({ dir: '/missing/pages', style: 'nextjs' })))
add('resolve-missing', () => expectError(() => Bun.resolveSync('./missing-module', process.cwd())))
add('which', () => {
  Bun.which('sh')
  Bun.which('missing-command')
})
