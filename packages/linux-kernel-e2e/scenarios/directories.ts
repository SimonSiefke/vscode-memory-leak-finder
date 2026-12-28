import assert from 'node:assert/strict'
import {
  cp,
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  opendir,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  statfs,
  symlink,
  unlink,
} from 'node:fs/promises'
import { resolve } from 'node:path'

export const directories = {
  'create-remove': async () => {
    await mkdir('new')
    assert.ok((await stat('new')).isDirectory())
    await rmdir('new')
  },
  nested: async () => {
    await mkdir('new/a/b', { recursive: true })
    assert.ok((await stat('new/a/b')).isDirectory())
    await rm('new', { recursive: true })
  },
  temporary: async () => {
    const path = await mkdtemp('scratch-')
    assert.deepEqual(await readdir(path), [])
    await rmdir(path)
  },
  'rename-tree': async () => {
    await rename('tree', 'moved')
    assert.ok((await stat('moved/sub/item')).isFile())
    await rename('moved', 'tree')
  },
  'recursive-copy': async () => {
    await cp('tree', 'copy', { recursive: true })
    assert.ok((await stat('copy/sub/item')).isFile())
    await rm('copy', { recursive: true })
  },
  entries: async () => {
    const entries = await readdir('tree', { withFileTypes: true })
    assert.ok(entries.some((item) => item.name === 'sub' && item.isDirectory()))
  },
  walk: async () => {
    const names = await readdir('tree', { recursive: true })
    assert.ok(names.includes('sub/item'))
  },
  iterate: async () => {
    const names = []
    for await (const entry of await opendir('tree', { bufferSize: 1 })) names.push(entry.name)
    assert.deepEqual(names.sort(), ['file', 'sub'])
  },
  'iterate-break': async () => {
    for await (const entry of await opendir('tree')) {
      assert.ok(entry.name)
      return
    }
    assert.fail('Expected a directory entry')
  },
  'open-and-sync': async () => {
    await using dir = await open('tree')
    assert.ok((await dir.stat()).isDirectory())
    await dir.sync()
  },
  'filesystem-stats': async () => {
    assert.ok((await statfs('tree')).bsize > 0)
  },
  'hard-link': async () => {
    await link('input', 'alias')
    assert.equal((await stat('input')).nlink, 2)
    await unlink('alias')
    assert.equal((await stat('input')).nlink, 1)
  },
  'symbolic-link': async () => {
    await symlink('input', 'alias')
    assert.ok((await lstat('alias')).isSymbolicLink())
    assert.equal(await readlink('alias'), 'input')
    await unlink('alias')
  },
  'resolve-chain': async () => {
    await symlink('tree/sub', 'alias')
    await symlink('alias/item', 'last')
    assert.equal(await realpath('last'), resolve('tree/sub/item'))
    await unlink('last')
    await unlink('alias')
  },
  'rename-open-directory': async () => {
    await using dir = await open('tree')
    await rename('tree', 'moved')
    assert.equal((await dir.stat()).ino, (await stat('moved')).ino)
    await rename('moved', 'tree')
  },
  'move-between-directories': async () => {
    const original = await stat('tree/file')
    await rename('tree/file', 'tree/sub/file')
    assert.equal((await stat('tree/sub/file')).ino, original.ino)
    await rename('tree/sub/file', 'tree/file')
  },
}
