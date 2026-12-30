import { mkdirSync, readdirSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { createWriteStream } from 'node:fs'
import { Writable } from 'node:stream'
import type { Scenario } from '../../src/types.ts'
import { exchange, multipart, type Request } from './shared-http/exchange.ts'

export const packages = { fastify: '5.12.10', '@fastify/multipart': '10.1.10' }

let Fastify: any
let multipartPlugin: any
const apps: Record<string, any> = {}

const blackHole = () => new Writable({ write: (_, __, done) => done() })

const handlers: Record<string, (request: any) => Promise<unknown>> = {
  file: async (request) => {
    const file = await request.file()
    await file?.toBuffer()
  },
  'file-pipeline': async (request) => {
    const file = await request.file()
    if (file) await pipeline(file.file, blackHole())
  },
  'file-disk': async (request) => {
    const file = await request.file()
    if (file) await pipeline(file.file, createWriteStream('fastify-multipart.txt'))
  },
  'file-destroyed': async (request) => {
    const file = await request.file()
    file?.file.destroy()
  },
  'files-loop': async (request) => {
    for await (const file of request.files()) await file.toBuffer()
  },
  'files-early-exit': async (request) => {
    for await (const file of request.files()) {
      await file.toBuffer()
      break
    }
  },
  parts: async (request) => {
    for await (const part of request.parts()) if (part.file) await part.toBuffer()
  },
  'parts-resume': async (request) => {
    for await (const part of request.parts()) if (part.file) part.file.resume()
  },
  save: async (request) => {
    await request.saveRequestFiles({ tmpdir: './fastify-multipart' })
  },
  'handler-throws': async (request) => {
    await request.file()
    throw Object.assign(new Error('handler'), { statusCode: 418 })
  },
  unread: async () => {},
}

const pluginOptions: Record<string, object> = {
  stream: {},
  limits: { limits: { fileSize: 10, files: 1, fields: 1, parts: 2 } },
  body: { attachFieldsToBody: true },
  'body-key-values': { attachFieldsToBody: 'keyValues' },
  'body-on-file': {
    attachFieldsToBody: true,
    async onFile(part: any) {
      await pipeline(part.file, blackHole())
    },
  },
}

const createApp = (options: object) => {
  const app = Fastify()
  app.register(multipartPlugin, options)
  for (const [name, handler] of Object.entries(handlers)) {
    app.post(`/${name}`, async (request: any) => {
      await handler(request)
      return {}
    })
  }
  app.post('/body', async () => ({}))
  return app
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: Fastify } = await importPackage('fastify'))
  ;({ default: multipartPlugin } = await importPackage('@fastify/multipart'))
  mkdirSync('fastify-multipart', { recursive: true })
  for (const [name, options] of Object.entries(pluginOptions)) {
    apps[name] = createApp(options)
    await apps[name].listen({ port: 0, host: '127.0.0.1' })
  }
}

const small = [
  { name: 'field', value: 'abc' },
  { name: 'json', type: 'application/json', value: '{"a":1}' },
  { name: 'a', filename: 'a.txt', type: 'text/plain', value: 'a'.repeat(100) },
  { name: 'b', filename: 'b.txt', type: 'text/plain', value: 'b'.repeat(100) },
]
const large = [{ name: 'a', filename: 'a.txt', type: 'text/plain', value: 'a'.repeat(300_000) }]

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, app: string, path: string, request: Request) => {
  scenarios[name] = { run: () => exchange(apps[app].server, path, request) }
}

for (const name of Object.keys(handlers)) {
  const status = name === 'handler-throws' ? 418 : 200
  add(name, 'stream', `/${name}`, { ...multipart(small), status })
  add(`${name}-large`, 'stream', `/${name}`, { ...multipart(large), status })
  add(`${name}-cut-off`, 'stream', `/${name}`, { ...multipart(large), ending: 'during-request' })
}
for (const name of ['file', 'parts', 'save', 'files-loop']) {
  add(`${name}-truncated`, 'stream', `/${name}`, { ...multipart(small, false), status: name === 'file' ? 200 : 500 })
  add(`${name}-limits`, 'limits', `/${name}`, { ...multipart(small), status: 413 })
}
for (const app of ['body', 'body-key-values', 'body-on-file']) {
  add(`${app}-attached`, app, '/body', multipart(small))
  add(`${app}-cut-off`, app, '/body', { ...multipart(large), ending: 'during-request' })
}
add('body-save', 'body', '/save', multipart(small))
add('invalid-content-type', 'stream', '/file', {
  method: 'POST',
  body: '{}',
  headers: { 'Content-Type': 'application/json' },
  status: 406,
})
add('missing-boundary', 'stream', '/file', { method: 'POST', body: 'x', headers: { 'Content-Type': 'multipart/form-data' }, status: 500 })
add('prototype-field', 'stream', '/parts', { ...multipart([{ name: '__proto__', value: 'x' }]), status: 400 })
add('invalid-json-field', 'stream', '/parts', { ...multipart([{ name: 'a', type: 'application/json', value: '{' }]), status: 406 })
add('empty-form', 'stream', '/parts', multipart([]))
scenarios['temporary-files-removed'] = {
  async run() {
    await exchange(apps.stream.server, '/save', multipart(small))
    for (let attempt = 0; readdirSync('fastify-multipart').length; attempt++) {
      if (attempt > 1000) throw new Error('Temporary files were not removed')
      await new Promise(setImmediate)
    }
  },
}
scenarios['instance-per-cycle'] = {
  async run() {
    const app = createApp({})
    await app.listen({ port: 0, host: '127.0.0.1' })
    await exchange(app.server, '/file', multipart(small))
    await app.close()
  },
}
