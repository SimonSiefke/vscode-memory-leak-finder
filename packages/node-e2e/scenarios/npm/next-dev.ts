import { readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Scenario } from '../../src/types.ts'
import { createFixture, loadNext, packages, read, start } from './next.ts'

export { packages }

// The runner kills the measured process, so its folder is removed by the next one.
const removeStaleFixtures = async () => {
  const parent = process.argv[3]
  for (const folder of await readdir(parent)) {
    const pid = Number(/^fixture-dev-(\d+)-/.exec(folder)?.[1])
    if (!pid) continue
    try {
      process.kill(pid, 0)
    } catch {
      await rm(join(parent, folder), { recursive: true, force: true })
    }
  }
}

let root: string
let port: number
export const load = async (importPackage: (name: string) => Promise<any>) => {
  await removeStaleFixtures()
  root = await createFixture(`dev-${process.pid}`, false)
  await loadNext(importPackage, 'development')
  ;({ port } = await start(root, true))
}

let counter = 0
// Polls because the rebuild isn't observable from the outside. A request triggers the compilation.
const edit = async (file: string, content: (marker: string) => string, path: string, status = 200) => {
  const marker = `edit-${++counter}`
  await writeFile(join(root, file), content(marker))
  while (!(await read(path, status, {}, port)).includes(marker));
}

export const scenarios: Record<string, Scenario> = {
  'request-page': { run: async () => void (await read('/dynamic', 200, {}, port)) },
  'request-throws': { run: async () => void (await read('/throws', 500, {}, port)) },
  'request-route': { run: async () => void (await read('/api', 200, {}, port)) },
  'request-pages': { run: async () => void (await read('/legacy', 200, {}, port)) },
  'request-not-found': { run: async () => void (await read('/nope', 404, {}, port)) },
  'request-stream': { run: async () => void (await read('/stream', 200, {}, port)) },
  'edit-page': { run: () => edit('app/page.js', (marker) => `export default () => <h1>${marker}</h1>`, '/') },
  'edit-client-component': {
    run: () =>
      edit('app/dynamic/counter.js', (marker) => `'use client'\nexport const Counter = () => <button>${marker}</button>`, '/dynamic'),
  },
  'edit-route': {
    run: () => edit('app/api/edited/route.js', (marker) => `export const GET = () => new Response('${marker}')`, '/api/edited'),
  },
  'edit-pages': { run: () => edit('pages/legacy.js', (marker) => `export default () => <p>${marker}</p>`, '/legacy') },
}
