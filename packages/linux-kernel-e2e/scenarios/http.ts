import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Agent, createServer, request } from 'node:http'
import { text } from 'node:stream/consumers'

interface Options {
  method?: string
  body?: string[]
  keepAlive?: boolean
  parallel?: boolean
  chunked?: boolean
  trailers?: boolean
  status?: number
}

const exchange =
  (options: Options = {}) =>
  async () => {
    const { method = 'GET', body = [], keepAlive = false, parallel = false, chunked = false, trailers = false, status = 200 } = options
    await using server = createServer(async (req, res) => {
      const received = await text(req)
      res.statusCode = status
      if (trailers) res.setHeader('Trailer', 'X-Finished')
      if (chunked) res.write('start-')
      if (trailers) res.addTrailers({ 'X-Finished': 'yes' })
      res.end(received || 'done')
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const agent = new Agent({ keepAlive })
    const send = async () => {
      const req = request({ host: '127.0.0.1', port: address.port, agent, method })
      const response = once(req, 'response')
      for (const chunk of body) req.write(chunk)
      req.end()
      const [res] = await response
      const reply = await text(res)
      assert.equal(res.statusCode, status)
      const expected = method === 'HEAD' || status === 204 ? '' : (chunked ? 'start-' : '') + (body.join('') || 'done')
      assert.equal(reply, expected)
      if (trailers) assert.equal(res.trailers['x-finished'], 'yes')
      return req.reusedSocket
    }
    try {
      if (parallel) await Promise.all([send(), send()])
      else {
        await send()
        if (keepAlive) assert.equal(await send(), true)
      }
    } finally {
      agent.destroy()
      server.closeAllConnections()
    }
  }

export const http = {
  get: exchange(),
  head: exchange({ method: 'HEAD' }),
  'no-content': exchange({ status: 204 }),
  post: exchange({ method: 'POST', body: ['body'] }),
  upload: exchange({ method: 'PUT', body: ['a'.repeat(65536), 'b'.repeat(65536)] }),
  'chunked-request': exchange({ method: 'POST', body: ['one', 'two', 'three'] }),
  'chunked-response': exchange({ chunked: true }),
  trailers: exchange({ chunked: true, trailers: true }),
  'keep-alive': exchange({ keepAlive: true }),
  parallel: exchange({ parallel: true }),
}
