import { mkdirSync } from 'node:fs'
import { chmod, mkdir, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { chokidar: '6.0.1' }
let chokidar: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  chokidar = await importPackage('chokidar')
}

let counter = 0
const content = () => `${++counter}`.padEnd(8 + (counter % 50), 'x')

const seen = (watcher: any, events: string, path: string): Promise<void> =>
  new Promise((done, fail) => {
    const cleanup = () => {
      watcher.off('all', onAll)
      watcher.off('error', onError)
    }
    const onAll = (name: string, changed: string) => {
      if (!events.split(',').includes(name) || resolve(changed) !== path) return
      cleanup()
      done()
    }
    const onError = (error: Error) => {
      cleanup()
      fail(error)
    }
    watcher.on('all', onAll)
    watcher.on('error', onError)
  })

const createFolder = async (name: string): Promise<string> => {
  const folder = resolve(`chokidar-${name}`)
  await mkdir(join(folder, 'sub/deep'), { recursive: true })
  for (const file of ['a.txt', 'b.txt', 'sub/c.txt', 'sub/deep/d.txt']) await writeFile(join(folder, file), content())
  return folder
}

const open = async (paths: string | readonly string[], options: object = {}) => {
  const watcher = chokidar.watch(paths, options)
  await nextEvent(watcher, 'ready')
  return watcher
}

type Operation = (watcher: any, folder: string) => Promise<void>

const createFile: Operation = async (watcher, folder) => {
  const path = join(folder, `new-${++counter}.txt`)
  const added = seen(watcher, 'add', path)
  await writeFile(path, content())
  await added
  const removed = seen(watcher, 'unlink', path)
  await unlink(path)
  await removed
}

const operations: Record<string, Operation> = {
  change: async (watcher, folder) => {
    const path = join(folder, 'a.txt')
    const changed = seen(watcher, 'change', path)
    await writeFile(path, content())
    await changed
  },
  'change-deep': async (watcher, folder) => {
    const path = join(folder, 'sub/deep/d.txt')
    const changed = seen(watcher, 'change', path)
    await writeFile(path, content())
    await changed
  },
  'add-unlink': createFile,
  'add-unlink-folder': async (watcher, folder) => {
    const path = join(folder, `folder-${++counter}`)
    const added = seen(watcher, 'add', join(path, 'inner/file.txt'))
    await mkdir(join(path, 'inner'), { recursive: true })
    await writeFile(join(path, 'inner/file.txt'), content())
    await added
    const removed = seen(watcher, 'unlinkDir', path)
    await rm(path, { recursive: true })
    await removed
  },
  rename: async (watcher, folder) => {
    const from = join(folder, `from-${++counter}.txt`)
    const to = join(folder, `to-${counter}.txt`)
    const created = seen(watcher, 'add', from)
    await writeFile(from, content())
    await created
    const moved = Promise.all([seen(watcher, 'add', to), seen(watcher, 'unlink', from)])
    await rename(from, to)
    await moved
    const removed = seen(watcher, 'unlink', to)
    await unlink(to)
    await removed
  },
  'rename-folder': async (watcher, folder) => {
    const from = join(folder, `folder-from-${++counter}`)
    const to = join(folder, `folder-to-${counter}`)
    const created = seen(watcher, 'add', join(from, 'x.txt'))
    await mkdir(from)
    await writeFile(join(from, 'x.txt'), content())
    await created
    const moved = Promise.all([seen(watcher, 'add', join(to, 'x.txt')), seen(watcher, 'unlinkDir', from)])
    await rename(from, to)
    await moved
    const removed = seen(watcher, 'unlinkDir', to)
    await rm(to, { recursive: true })
    await removed
  },
  'atomic-save': async (watcher, folder) => {
    const path = join(folder, 'b.txt')
    const changed = seen(watcher, 'change', path)
    await writeFile(`${path}~`, content())
    await rename(`${path}~`, path)
    await changed
  },
  'symlink-file': async (watcher, folder) => {
    const path = join(folder, `link-${++counter}.txt`)
    const added = seen(watcher, 'add', path)
    await symlink(join(folder, 'a.txt'), path)
    await added
    const removed = seen(watcher, 'unlink', path)
    await unlink(path)
    await removed
  },
  'symlink-folder': async (watcher, folder) => {
    const path = join(folder, `link-${++counter}`)
    const added = seen(watcher, 'add', join(path, 'x.txt'))
    await symlink(join(folder, '../chokidar-link-target'), path)
    await added
    const removed = seen(watcher, 'unlinkDir', path)
    await unlink(path)
    await removed
  },
  'add-unwatch-same-file': async (watcher) => {
    const path = resolve('chokidar-extra/a.txt')
    const added = seen(watcher, 'add', path)
    watcher.add(path)
    await added
    watcher.unwatch(path)
  },
  'add-unwatch-same-folder': async (watcher) => {
    const path = resolve('chokidar-extra')
    const added = seen(watcher, 'add', join(path, 'sub/deep/d.txt'))
    watcher.add(path)
    await added
    watcher.unwatch(path)
  },
  // Like a bundler that watches files outside of its root and never unwatches them.
  'add-file-delete-file': async (watcher) => {
    const path = resolve(`chokidar-extra/extra-${++counter}.txt`)
    await writeFile(path, content())
    const added = seen(watcher, 'add', path)
    watcher.add(path)
    await added
    const removed = seen(watcher, 'unlink', path)
    await unlink(path)
    await removed
    watcher.unwatch(path)
  },
  'add-missing-path-appears': async (watcher) => {
    const path = resolve('chokidar-extra/missing/file.txt')
    const added = seen(watcher, 'add', path)
    watcher.add(path)
    await mkdir(join(path, '..'))
    await writeFile(path, content())
    await added
    const removed = seen(watcher, 'unlink', path)
    await rm(join(path, '..'), { recursive: true })
    await removed
    watcher.unwatch(path)
  },
  'root-deleted-recreated': async (watcher, folder) => {
    const removed = seen(watcher, 'unlinkDir', folder)
    await rm(folder, { recursive: true })
    await removed
    // Quickly recreated files are reported as a change.
    const added = seen(watcher, 'add,change', join(folder, 'a.txt'))
    await mkdir(folder)
    await writeFile(join(folder, 'a.txt'), content())
    await added
  },
  'change-burst': async (watcher, folder) => {
    const paths = Array.from({ length: 10 }, (_, index) => join(folder, `burst-${index}.txt`))
    const added = Promise.all(paths.map((path) => seen(watcher, 'add', path)))
    await Promise.all(paths.map((path) => writeFile(path, content())))
    await added
    const removed = Promise.all(paths.map((path) => seen(watcher, 'unlink', path)))
    await Promise.all(paths.map((path) => unlink(path)))
    await removed
  },
}

const configurations: Record<string, { options: object; only?: readonly string[] }> = {
  auto: { options: {} },
  recursive: { options: { backend: 'native-recursive' } },
  polling: { options: { backend: 'polling', pollingInterval: 10 } },
  'await-write-finish': {
    options: { awaitWriteFinish: { stabilityThreshold: 20, pollInterval: 5 } },
    only: ['change', 'add-unlink', 'add-unlink-folder', 'rename', 'atomic-save', 'change-burst'],
  },
  'always-stat': { options: { alwaysStat: true, atomic: false }, only: ['change', 'add-unlink', 'add-unlink-folder', 'symlink-folder'] },
  'no-follow': { options: { followSymlinks: false }, only: ['symlink-file', 'rename'] },
}

const listeners = { add: noop, change: noop, unlink: noop, addDir: noop, unlinkDir: noop }

export const scenarios: Record<string, Scenario> = {}

for (const [configuration, { only, options }] of Object.entries(configurations)) {
  for (const [operation, run] of Object.entries(operations)) {
    if (only && !only.includes(operation)) continue
    const name = `${configuration}-${operation}`
    let watcher: any
    let folder: string
    scenarios[`shared-${name}`] = {
      async setup() {
        await mkdir(resolve('chokidar-link-target'), { recursive: true })
        await writeFile(resolve('chokidar-link-target/x.txt'), 'x')
        await createFolder('extra')
        folder = await createFolder(`shared-${name}`)
        watcher = await open(folder, options)
      },
      run: () => run(watcher, folder),
      teardown: () => watcher.close(),
    }
  }

  const folder = resolve(`chokidar-own-${configuration}`)
  const create = (run: () => Promise<void>): Scenario => ({
    async setup() {
      await createFolder(`own-${configuration}`)
    },
    run,
  })
  scenarios[`own-${configuration}-ready-close`] = create(async () => {
    const watcher = await open(folder, options)
    for (const [event, listener] of Object.entries(listeners)) watcher.on(event, listener)
    await watcher.close()
  })
  scenarios[`own-${configuration}-close-before-ready`] = create(async () => {
    const watcher = chokidar.watch(folder, options)
    await watcher.close()
  })
  scenarios[`own-${configuration}-close-during-scan`] = create(async () => {
    const watcher = chokidar.watch(folder, options)
    await nextEvent(watcher, 'add')
    await watcher.close()
  })
  scenarios[`own-${configuration}-change-close`] = create(async () => {
    const watcher = await open(folder, options)
    await operations.change(watcher, folder)
    await watcher.close()
  })
  scenarios[`own-${configuration}-add-unlink-close`] = create(async () => {
    const watcher = await open(folder, options)
    await createFile(watcher, folder)
    await watcher.close()
  })
  scenarios[`own-${configuration}-close-while-changing`] = create(async () => {
    const watcher = await open(folder, options)
    const pending = nextEvent(watcher, 'raw')
    const written = writeFile(join(folder, 'b.txt'), content())
    await pending
    await Promise.all([watcher.close(), written])
  })
  scenarios[`own-${configuration}-single-file`] = create(async () => {
    const watcher = await open(join(folder, 'a.txt'), options)
    await watcher.close()
  })
  scenarios[`own-${configuration}-missing-path-close`] = create(async () => {
    const watcher = await open(join(folder, 'missing/file.txt'), options)
    await watcher.close()
  })
  scenarios[`own-${configuration}-unwatch-close`] = create(async () => {
    const watcher = await open([folder, resolve('.')], { ...options, depth: 1 })
    watcher.unwatch(folder)
    await watcher.close()
  })
}

let longLived: any
let longLivedFolder: string
const besideLongLived = (run: () => Promise<void>, options: object = {}): Scenario => ({
  async setup() {
    longLivedFolder = await createFolder('long-lived')
    longLived = await open(longLivedFolder, options)
  },
  run,
  teardown: () => longLived.close(),
})

for (const backend of ['auto', 'polling']) {
  const options = { backend, pollingInterval: 10 }
  scenarios[`second-watcher-${backend}-same-folder`] = besideLongLived(async () => {
    const watcher = await open(longLivedFolder, options)
    await watcher.close()
  }, options)
  scenarios[`second-watcher-${backend}-change`] = besideLongLived(async () => {
    const watcher = await open(longLivedFolder, options)
    await operations.change(watcher, longLivedFolder)
    await watcher.close()
  }, options)
}

const own = (run: (folder: string) => Promise<void>): Scenario => {
  const name = `misc-${++counter}`
  return {
    async setup() {
      await createFolder(name)
    },
    run: () => run(resolve(`chokidar-${name}`)),
  }
}

scenarios['ignored-matchers'] = own(async (folder) => {
  const watcher = await open('.', {
    cwd: folder,
    ignored: [/deep/, 'b.txt', { path: 'sub', recursive: true }, (path: string, stats: any) => stats?.isFile() && path.endsWith('.log')],
  })
  watcher.getWatched()
  await watcher.close()
})
scenarios['ignored-throws'] = own(async (folder) => {
  const watcher = chokidar.watch(folder, {
    ignored: (path: string) => {
      if (path.endsWith('c.txt')) throw new Error('Expected')
      return false
    },
  })
  await nextEvent(watcher, 'error')
  await watcher.close()
})
scenarios['permission-denied'] = own(async (folder) => {
  const locked = join(folder, 'locked')
  mkdirSync(locked, { recursive: true })
  await chmod(locked, 0)
  const watcher = chokidar.watch(folder)
  await nextEvent(watcher, 'error')
  await watcher.close()
  await chmod(locked, 0o700)
})
scenarios['pending-write-close'] = own(async (folder) => {
  const watcher = await open(folder, { awaitWriteFinish: { stabilityThreshold: 60_000, pollInterval: 10_000 } })
  const raw = nextEvent(watcher, 'raw')
  await writeFile(join(folder, 'a.txt'), content())
  await raw
  await watcher.close()
})
scenarios['atomic-pending-close'] = own(async (folder) => {
  const watcher = await open(folder, { atomic: 60_000 })
  const path = join(folder, 'gone.txt')
  const added = seen(watcher, 'add', path)
  await writeFile(path, 'x')
  await added
  const raw = nextEvent(watcher, 'raw')
  await unlink(path)
  await raw
  await watcher.close()
})
scenarios['many-watchers'] = own(async (folder) => {
  const watchers = await Promise.all(Array.from({ length: 5 }, () => open(folder)))
  await Promise.all(watchers.map((watcher) => watcher.close()))
})
scenarios['close-twice'] = own(async (folder) => {
  const watcher = await open(folder)
  await Promise.all([watcher.close(), watcher.close()])
  await watcher.close()
})
scenarios['not-persistent'] = own(async (folder) => {
  const watcher = await open(folder, { persistent: false })
  await watcher.close()
})
scenarios['listener-removal'] = {
  ...besideLongLived(async () => {
    for (const [event, listener] of Object.entries(listeners)) longLived.on(event, listener)
    for (const [event, listener] of Object.entries(listeners)) longLived.off(event, listener)
  }),
}
