import type http from 'node:http'
import net from 'node:net'
import { Readable } from 'node:stream'
import { nextEvent, noop, waitForClose } from '../../../src/helpers.ts'

export type Ending = 'complete' | 'before-headers' | 'during-request' | 'during-handler' | 'during-reply' | 'reset-reply'

export interface Request {
  readonly method?: string
  readonly headers?: Record<string, string>
  readonly body?: string
  readonly ending?: Ending
  readonly status?: number
}

// Uses one connection per request and returns when the server has closed its side too.
export const exchange = async (
  server: http.Server,
  path: string,
  { body = '', ending = 'complete', headers = {}, method = 'GET', status = 200 }: Request = {},
): Promise<string> => {
  const accepted = nextEvent(server, 'connection')
  const client = net.connect((server.address() as net.AddressInfo).port, '127.0.0.1')
  client.on('error', noop)
  const closed = waitForClose(await accepted)
  let text = ''
  if (ending === 'before-headers') {
    await new Promise((resolve) => client.write(`${method} ${path} HTTP/1.1\r\nHost: a\r\nX-Cut`, resolve))
    client.destroy()
    await closed
    return text
  }
  const requested = nextEvent(server, 'request')
  const allHeaders = { Host: 'a', Connection: 'close', ...(body && { 'Content-Length': Buffer.byteLength(body) }), ...headers }
  const head = Object.entries(allHeaders).map(([name, value]) => `${name}: ${value}\r\n`)
  const sent = ending === 'during-request' ? body.slice(0, body.length / 2) : body
  client.write(`${method} ${path} HTTP/1.1\r\n${head.join('')}\r\n${sent}`)
  if (ending === 'complete') {
    client.on('data', (data) => (text += data.toString('latin1')))
    await waitForClose(client)
    if (Number(text.slice(9, 12)) !== status) throw new Error(`${path}: expected ${status}, got ${text.slice(0, 500)}`)
  } else if (ending.endsWith('reply')) {
    await nextEvent(client, 'data')
    if (ending === 'reset-reply') client.resetAndDestroy()
    else client.destroy()
  } else {
    await requested
    client.destroy()
  }
  await closed
  return text
}

export const endless = () =>
  new Readable({
    read() {
      setImmediate(() => this.push('x'.repeat(1000)))
    },
  })

export const multipart = (parts: readonly { name: string; filename?: string; type?: string; value: string }[], complete = true) => {
  const body = parts.map(({ filename, name, type, value }) => {
    const file = filename ? `; filename="${filename}"` : ''
    const contentType = type ? `\r\nContent-Type: ${type}` : ''
    return `--cut\r\nContent-Disposition: form-data; name="${name}"${file}${contentType}\r\n\r\n${value}\r\n`
  })
  return {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/form-data; boundary=cut' },
    body: body.join('') + (complete ? '--cut--\r\n' : ''),
  }
}
