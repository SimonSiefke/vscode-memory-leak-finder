import { expect, test } from '@jest/globals'
import { channelSnippet, summarizeCommands, type ProcessStats } from '../src/ipcCodecInstrumentation.ts'

/**
 * Minimal stand-in for the compiled ipc.js module: JSON "codec", a
 * ChannelClient and ChannelServer with VS Code's method names, and an
 * IPCClient-like pair that both receive every message.
 */
const createModule = (): any => {
  const source = `
    let serialize = (writer, data) => { writer.parts.push(JSON.stringify(data ?? null)) };
    let deserialize = (reader) => JSON.parse(reader.parts[reader.index++]);
    const encode = (header, body) => { const writer = { parts: [] }; serialize(writer, header); serialize(writer, body); return { parts: writer.parts, byteLength: writer.parts.join('').length } };
    const decode = (message) => { const reader = { parts: message.parts, index: 0 }; return [deserialize(reader), deserialize(reader)] };
    class ChannelServer {
      constructor(outbox) { this.outbox = outbox; this.received = [] }
      send(header, body) { return this.sendBuffer(encode(header, body)) }
      sendBuffer(message) { this.outbox.push(message); return message.byteLength }
      onRawMessage(message) { const [header, body] = decode(message); if (header[0] < 200) { this.received.push(body); this.send([201, header[1]], 'result:' + body) } }
    }
    class ChannelClient {
      constructor(outbox) { this.outbox = outbox; this.responses = [] }
      send(header, body) { return this.sendBuffer(encode(header, body)) }
      sendBuffer(message) { this.outbox.push(message); return message.byteLength }
      call(id, channel, command, arg) { this.send([100, id, channel, command], arg) }
      onBuffer(message) { const [header, body] = decode(message); if (header[0] >= 200) { this.responses.push(body) } }
    }
    ${channelSnippet}
    return { ChannelServer, ChannelClient };
  `
  return new Function(source)()
}

test('channel instrumentation attributes encode/decode per command and labels discarded decodes', () => {
  delete (globalThis as any).__vscodeIpcCodecStats
  const { ChannelClient, ChannelServer } = createModule()

  // renderer: IPCClient = client + server on the same protocol
  const rendererOut: any[] = []
  const rendererClient = new ChannelClient(rendererOut)
  const rendererServer = new ChannelServer(rendererOut)
  // shared process: server answering the renderer
  const sharedOut: any[] = []
  const sharedServer = new ChannelServer(sharedOut)

  rendererClient.call(7, 'extensions', 'getInstalled', 'arg')
  sharedServer.onRawMessage(rendererOut.shift())
  const response = sharedOut.shift()
  // both halves of the renderer's IPCClient see the response
  rendererClient.onBuffer(response)
  rendererServer.onRawMessage(response)

  expect(rendererClient.responses).toEqual(['result:arg'])
  expect(sharedServer.received).toEqual(['arg'])

  const stats = (globalThis as any).__vscodeIpcCodecStats
  expect(stats.errors).toEqual([])
  const entry = stats.channel['extensions.getInstalled']
  // request out + response out, request in + response in (all in one global here)
  expect(entry.outCount).toBe(2)
  expect(entry.inCount).toBe(2)
  expect(entry.outBytes).toBeGreaterThan(0)
  expect(stats.channel['(discarded by ChannelServer)'].inCount).toBe(1)
  expect(stats.channel['(unknown)']).toBeUndefined()
})

test('summarizeCommands sums processes per run and takes medians across runs', () => {
  const entry = (encodeMs: number, decodeMs: number, outBytes = 0, outCount = 0) => ({
    decodeMs,
    encodeMs,
    inBytes: 0,
    inCount: 0,
    outBytes,
    outCount,
    sendMs: 0,
  })
  const run = (scale: number): ProcessStats[] => [
    { channel: { 'a.b': entry(2 * scale, 0, 100, 1) }, rpc: {} },
    { channel: { 'a.b': entry(0, 1 * scale) }, rpc: { 'X.$y': entry(1, 1, 10, 1) } },
  ]

  const rows = summarizeCommands([run(1), run(2), run(3)])

  expect(rows[0]).toMatchObject({ bytes: 100, codecMs: 6, decodeMs: 2, encodeMs: 4, key: 'a.b', kind: 'channel', messages: 1 })
  expect(rows[1]).toMatchObject({ codecMs: 2, key: 'X.$y', kind: 'rpc' })
})
