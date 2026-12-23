import fs from 'node:fs'
import { callback, expectError, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['misc-promises-watch-return']

export const scenarios: Record<string, Scenario> = {}
const f = fs as any

const prepare = () => {
  fs.mkdirSync('dir/sub', { recursive: true })
  fs.writeFileSync('file', 'hello')
  fs.writeFileSync('dir/a', 'a')
  fs.rmSync('link', { force: true })
  fs.symlinkSync('file', 'link')
}

// Every operation leaves the folder as it was, in all three API styles.
const operations: Record<string, (call: (name: string, ...args: any[]) => any) => Promise<unknown>> = {
  access: (call) => call('access', 'file'),
  'append-file': (call) => call('appendFile', 'append', ''),
  chmod: (call) => call('chmod', 'file', 0o644),
  'copy-file': (call) => call('copyFile', 'file', 'copy'),
  cp: (call) => call('cp', 'dir', 'dir-copy', { recursive: true }),
  link: async (call) => {
    await call('link', 'file', 'hard-link')
    await call('unlink', 'hard-link')
  },
  lstat: (call) => call('lstat', 'link'),
  mkdir: async (call) => {
    await call('mkdir', 'new/nested', { recursive: true })
    await call('rm', 'new', { recursive: true })
  },
  mkdtemp: async (call) => call('rmdir', await call('mkdtemp', 'temp-')),
  opendir: async (call) => (await call('opendir', 'dir')).closeSync(),
  'read-file': (call) => call('readFile', 'file', 'utf8'),
  readdir: (call) => call('readdir', 'dir'),
  'readdir-recursive': (call) => call('readdir', 'dir', { recursive: true, withFileTypes: true }),
  readlink: (call) => call('readlink', 'link'),
  realpath: (call) => call('realpath', 'link'),
  rename: async (call) => {
    await call('writeFile', 'rename-a', 'a')
    await call('rename', 'rename-a', 'rename-b')
  },
  stat: (call) => call('stat', 'file'),
  'stat-bigint': (call) => call('stat', 'file', { bigint: true }),
  statfs: (call) => call('statfs', '.'),
  symlink: async (call) => {
    await call('symlink', 'file', 'new-link')
    await call('unlink', 'new-link')
  },
  truncate: (call) => call('truncate', 'copy-truncate'),
  utimes: (call) => call('utimes', 'file', 1, 1),
  'write-file': (call) => call('writeFile', 'written', 'hello'),
}
const failing: Record<string, any[]> = {
  access: ['missing'],
  copyFile: ['missing', 'x'],
  lstat: ['missing'],
  mkdir: ['dir'],
  opendir: ['missing'],
  readFile: ['missing'],
  readdir: ['missing'],
  readlink: ['file'],
  realpath: ['missing'],
  rename: ['missing', 'x'],
  rm: ['missing'],
  rmdir: ['dir'],
  stat: ['missing'],
  unlink: ['missing'],
  writeFile: ['missing/file', 'a'],
}
const styles: Record<string, (name: string, ...args: any[]) => any> = {
  sync: (name, ...args) => f[`${name}Sync`](...args),
  callback: (name, ...args) => callback((done) => f[name](...args, done)),
  promises: (name, ...args) => f.promises[name](...args),
}
for (const [style, call] of Object.entries(styles)) {
  for (const [name, run] of Object.entries(operations)) {
    scenarios[`${style}-${name}`] = {
      setup() {
        prepare()
        fs.writeFileSync('copy-truncate', 'hello')
      },
      run: () => run(call),
    }
  }
  for (const [name, args] of Object.entries(failing)) {
    scenarios[`${style}-error-${name}`] = { setup: prepare, run: () => expectError(async () => call(name, ...args)) }
  }
}

const handles: Record<string, (handle: fs.promises.FileHandle) => unknown> = {
  close: noop,
  stat: (handle) => handle.stat(),
  read: (handle) => handle.read(Buffer.alloc(10), 0, 10, 0),
  readv: (handle) => handle.readv([Buffer.alloc(2), Buffer.alloc(2)]),
  'read-file': (handle) => handle.readFile(),
  write: (handle) => handle.write('a', 0),
  writev: (handle) => handle.writev([Buffer.from('a')]),
  sync: (handle) => handle.sync(),
  'read-lines': async (handle) => {
    for await (const _ of handle.readLines({ autoClose: false }));
  },
  'read-stream': (handle) => handle.createReadStream({ autoClose: false, signal: longLivedSignal }).toArray(),
  'read-stream-destroy': (handle) => waitForClose(handle.createReadStream({ autoClose: false }).destroy()),
  'write-stream': async (handle) => {
    const stream = handle.createWriteStream({ autoClose: false }).end('a')
    await nextEvent(stream, 'finish')
    // The handle can't be closed while the stream still uses it.
    await waitForClose(stream.destroy())
  },
  'web-stream': async (handle) => {
    for await (const _ of handle.readableWebStream());
  },
  'web-stream-cancel': (handle) => handle.readableWebStream().cancel(),
}
for (const [name, run] of Object.entries(handles)) {
  scenarios[`file-handle-${name}`] = {
    setup: prepare,
    async run() {
      const handle = await fs.promises.open(`handle-${name}`, 'w+')
      ;(handle as any).on('close', noop)
      await run(handle)
      await handle.close()
    },
  }
}

const misc: Record<string, () => unknown> = {
  'read-stream': () => fs.createReadStream('file', { signal: longLivedSignal }).toArray(),
  'read-stream-create-destroy': () => waitForClose(fs.createReadStream('file', { signal: longLivedSignal }).destroy()),
  'read-stream-error': () => waitForClose(fs.createReadStream('missing', { signal: longLivedSignal }).on('error', noop)),
  'read-stream-abort': async () => {
    const controller = new AbortController()
    const stream = fs.createReadStream('file', { signal: controller.signal }).on('error', noop)
    controller.abort()
    await waitForClose(stream)
  },
  'write-stream': () => waitForClose(fs.createWriteStream('stream', { signal: longLivedSignal }).end('a')),
  'write-stream-destroy': () => waitForClose(fs.createWriteStream('stream', { signal: longLivedSignal }).destroy()),
  'write-stream-error': () => waitForClose(fs.createWriteStream('missing/file', { signal: longLivedSignal }).on('error', noop)),
  'read-file-signal-callback': () => callback((done) => fs.readFile('file', { signal: longLivedSignal }, done)),
  'read-file-signal-promises': () => fs.promises.readFile('file', { signal: longLivedSignal }),
  'write-file-signal-callback': () => callback((done) => fs.writeFile('written', 'a', { signal: longLivedSignal }, done)),
  'write-file-signal-promises': () => fs.promises.writeFile('written', 'a', { signal: longLivedSignal }),
  'read-file-abort': async () => {
    const controller = new AbortController()
    const result = expectError(() => fs.promises.readFile('file', { signal: controller.signal }))
    controller.abort()
    await result
  },
  'watch-signal-close': () => {
    const watcher = fs.watch('dir', { signal: longLivedSignal })
    const closed = waitForClose(watcher)
    watcher.close()
    return closed
  },
  'watch-abort': () => {
    const controller = new AbortController()
    const closed = waitForClose(fs.watch('dir', { signal: controller.signal }))
    controller.abort()
    return closed
  },
  'watch-recursive-signal-close': () => {
    const watcher = fs.watch('dir', { signal: longLivedSignal, recursive: true })
    const closed = waitForClose(watcher)
    watcher.close()
    return closed
  },
  'watch-recursive-abort': () => {
    const controller = new AbortController()
    const closed = waitForClose(fs.watch('dir', { signal: controller.signal, recursive: true }))
    controller.abort()
    return closed
  },
  'watch-missing': () => expectError(() => fs.watch('missing', { signal: longLivedSignal })),
  'watch-ref-unref': () => {
    const watcher = fs.watch('dir')
    watcher.unref().ref()
    const closed = waitForClose(watcher)
    watcher.close()
    return closed
  },
  'watch-file-event': async () => {
    const watcher = fs.watchFile('watched-file', { interval: 5 }, noop)
    await new Promise((resolve) => setTimeout(resolve, 10))
    watcher.removeListener('change', noop)
    fs.unwatchFile('watched-file')
  },
  'promises-watch-abort': async () => {
    const controller = new AbortController()
    const next = expectError(() => (fs.promises.watch('dir', { signal: controller.signal }) as any).next())
    controller.abort()
    await next
  },
  'promises-watch-return': () => (fs.promises.watch('dir', { signal: longLivedSignal }) as any).return(),
  'opendir-iterate-break': async () => {
    for await (const _ of await fs.promises.opendir('dir')) break
  },
  'glob-callback': () => callback((done) => f.glob('dir/**', done)),
  'glob-sync': () => f.globSync('dir/**'),
  'glob-promises-break': async () => {
    for await (const _ of f.promises.glob('dir/**')) break
  },
  'open-close-callback': async () => {
    const fd = await callback<number>((done) => fs.open('file', done))
    await callback((done) => fs.read(fd, Buffer.alloc(5), 0, 5, 0, done))
    await callback((done) => fs.close(fd, done))
  },
  'write-stream-ready': async () => {
    const stream = fs.createWriteStream('stream')
    await nextEvent(stream, 'ready')
    stream.end()
    await waitForClose(stream)
  },
}
for (const [name, run] of Object.entries(misc)) {
  scenarios[`misc-${name}`] = {
    setup() {
      prepare()
      fs.writeFileSync('watched-file', 'a')
    },
    run,
  }
}
