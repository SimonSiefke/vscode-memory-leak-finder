import { afterEach, beforeEach, expect, test } from '@jest/globals'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { mockSourceMapSupportEntryPath } from '../src/parts/MockSourceMapSupportEntryPath/MockSourceMapSupportEntryPath.ts'

const execFileAsync = promisify(execFile)

// like source-map-support, which sets a handler when it is installed
const moduleBody = `exports.install = () => { Error.prepareStackTrace = () => 'mapped' }`

let folder = ''

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'mock-source-map-support-'))
})

afterEach(async () => {
  await rm(folder, { force: true, recursive: true })
})

const write = async (name: string, content: string): Promise<string> => {
  const path = join(folder, name)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
  return path
}

const run = async (originalEntry: string) => {
  const { stdout } = await execFileAsync(process.execPath, [mockSourceMapSupportEntryPath, 'arg'], {
    env: { ...process.env, VMLF_ORIGINAL_ENTRY: originalEntry },
    timeout: 10_000,
  })
  return JSON.parse(stdout)
}

const report = `console.log(JSON.stringify({ line: new Error().stack.split('\\n')[1]?.match(/:(\\d+):\\d+\\)?$/)?.[1], mapped: new Error().stack === 'mapped' }))`

test('mocks the module in node_modules', async () => {
  await write('node_modules/source-map-support/package.json', '{ "main": "./source-map-support.js" }')
  await write('node_modules/source-map-support/source-map-support.js', moduleBody)
  const entry = await write('main.cjs', `require('source-map-support').install()\n${report}`)
  expect(await run(entry)).toEqual({ line: '2', mapped: false })
}, 15_000)

test.each([
  ['method', `"node_modules/source-map-support/source-map-support.js"(exports2, module3) {`],
  ['method in a parent folder', `"../../node_modules/source-map-support/source-map-support.js"(exports2) {`],
  ['function property', `"node_modules/source-map-support/source-map-support.js": function(exports2, module3) {`],
])(
  'mocks the module in an esbuild bundle and keeps line numbers: %s',
  async (_name, header) => {
    const bundle = `var modules = {
  ${header}
    ${moduleBody.replace('exports', 'exports2')}
  }
}
var mod = { exports: {} }
Object.values(modules)[0](mod.exports, mod)
mod.exports.install()
${report}`
    const entry = await write('extension.cjs', bundle)
    expect(await run(entry)).toEqual({ line: '9', mapped: false })
  },
  15_000,
)

test('does not change other code', async () => {
  const entry = await write('main.cjs', `${moduleBody}\nexports.install()\n${report}`)
  expect(await run(entry)).toEqual({ mapped: true })
}, 15_000)

test('starts the original entry with its own path and a clean environment', async () => {
  const entry = await write(
    'main #1.mjs',
    `console.log(JSON.stringify({ argv: process.argv.slice(1), env: process.env.VMLF_ORIGINAL_ENTRY ?? null }))`,
  )
  expect(await run(entry)).toEqual({ argv: [entry, 'arg'], env: null })
}, 15_000)
