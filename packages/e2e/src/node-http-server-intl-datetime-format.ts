import assert from 'node:assert'
import type { TestContext } from '../types.ts'

interface DataResponse {
  readonly control: string
  readonly formatter: string
  readonly iterations: number
  readonly nodeMajorVersion: number
  readonly ok: boolean
  readonly outputsMatch: boolean
}

export const skip = Number.parseInt(process.versions.node, 10) < 22

const createServerSource = () => {
  return `import http from 'node:http'

const port = Number(process.env.MEMORY_LEAK_FINDER_SERVER_PORT)
const iterations = 5_000
const locale = 'en-US'
const fixedDate = new Date('2025-02-26T12:34:56.000Z')
const options = {
  dateStyle: 'medium',
  timeStyle: 'long',
  timeZone: 'UTC',
  hourCycle: 'h23',
}

const runRepeatedly = (format) => {
  let value = ''
  for (let i = 0; i < iterations; i++) {
    value = format()
  }
  return value
}

const server = http.createServer((request, response) => {
  if (request.url === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ ok: true }))
    return
  }

  if (request.url === '/data') {
    const control = runRepeatedly(() => fixedDate.toLocaleString(locale, options))
    const formatter = runRepeatedly(() => Intl.DateTimeFormat(locale, options).format(fixedDate))
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(
      JSON.stringify({
        control,
        formatter,
        iterations,
        nodeMajorVersion: Number.parseInt(process.versions.node, 10),
        ok: true,
        outputsMatch: control === formatter,
      }),
    )
    return
  }

  response.writeHead(404, { 'content-type': 'application/json' })
  response.end(JSON.stringify({ ok: false }))
})

server.listen(port, '127.0.0.1')
`
}

export const setup = async ({ Editor, Explorer, ExternalRuntime, Terminal, Workspace }: TestContext): Promise<void> => {
  await Terminal.killAll()
  await Editor.closeAll()
  await Workspace.setFiles([])
  await Explorer.focus()

  const { inspectPort, serverPort } = await ExternalRuntime.createPorts()
  await ExternalRuntime.startExternalRuntime({
    entryFile: 'server.js',
    entrySource: createServerSource(),
    inspectPort,
    runtimeName: 'node',
    serverPort,
  })
}

export const run = async ({ ExternalRuntime }: TestContext): Promise<void> => {
  const body = (await ExternalRuntime.getJson('/data')) as DataResponse
  assert.strictEqual(body.ok, true)
  assert.strictEqual(body.outputsMatch, true)
  assert.strictEqual(body.nodeMajorVersion >= 22, true)
  assert.strictEqual(body.iterations, 5_000)
  assert.strictEqual(body.control, body.formatter)
}

export const teardown = async ({ Editor, ExternalRuntime, Terminal, Workspace }: TestContext): Promise<void> => {
  await ExternalRuntime.dispose()
  await Terminal.killAll()
  await Editor.closeAll()
  await Workspace.setFiles([])
}
