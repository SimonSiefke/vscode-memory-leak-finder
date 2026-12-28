import assert from 'node:assert/strict'
import { once } from 'node:events'
import { watch } from 'node:fs'
import { appendFile, chmod, link, mkdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises'

// Subscribe before changing a fixture and verify delivery before closing the watcher.
const observed =
  (path: string, expected: string, change: () => Promise<void>, recursive = false) =>
  async () => {
    const watcher = watch(path, { recursive })
    try {
      const [[, name]] = await Promise.all([once(watcher, 'change', { signal: AbortSignal.timeout(3000) }), change()])
      assert.equal(name, expected)
    } finally {
      const closed = once(watcher, 'close')
      watcher.close()
      await closed
    }
  }

export const watches = {
  'file-write': observed('tree/file', 'file', () => writeFile('tree/file', 'changed')),
  'file-append': observed('tree/file', 'file', async () => {
    await appendFile('tree/file', 'b')
    await writeFile('tree/file', 'a')
  }),
  'file-mode': observed('tree/file', 'file', async () => {
    await chmod('tree/file', 0o600)
    await chmod('tree/file', 0o644)
  }),
  'create-file': observed('tree', 'new', async () => {
    await writeFile('tree/new', 'x')
    await unlink('tree/new')
  }),
  'remove-file': observed('tree', 'file', async () => {
    await unlink('tree/file')
    await writeFile('tree/file', 'a')
  }),
  'rename-file': observed('tree', 'file', async () => {
    await rename('tree/file', 'tree/moved')
    await rename('tree/moved', 'tree/file')
  }),
  'create-directory': observed('tree', 'new', async () => {
    await mkdir('tree/new')
    await rmdir('tree/new')
  }),
  link: observed('tree', 'alias', async () => {
    await link('input', 'tree/alias')
    await unlink('tree/alias')
  }),
  recursive: observed('tree', 'sub/item', () => writeFile('tree/sub/item', 'update'), true),
  'abort-subscription': async () => {
    const controller = new AbortController()
    const watcher = watch('tree', { signal: controller.signal })
    const closed = once(watcher, 'close')
    controller.abort()
    await closed
  },
}
