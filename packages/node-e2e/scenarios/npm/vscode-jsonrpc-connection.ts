import { PassThrough } from 'node:stream'
import { MessageChannel } from 'node:worker_threads'
import { expectError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-jsonrpc': '10.0.2' }

let rpc: any
let client: any
let server: any
let clientInput: PassThrough
let longLivedToken: any

const connect = (options?: any) => {
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  const a = rpc.createMessageConnection(new rpc.StreamMessageReader(toClient), new rpc.StreamMessageWriter(toServer), undefined, options)
  const b = rpc.createMessageConnection(new rpc.StreamMessageReader(toServer), new rpc.StreamMessageWriter(toClient), undefined, options)
  return { a, b, toServer, toClient }
}

const untilCancelled = (token: any) =>
  new Promise((_, reject) => {
    const cancel = () => reject(new rpc.ResponseError(-32800, 'cancelled'))
    if (token.isCancellationRequested) cancel()
    else token.onCancellationRequested(cancel)
  })

const addHandlers = (connection: any) => {
  connection.onRequest('echo', (value: any) => value)
  connection.onRequest('fail', () => {
    throw new Error('handler')
  })
  connection.onRequest('wait', untilCancelled)
  connection.onRequest('wait-for-event', (token: any) => new Promise<null>((resolve) => token.onCancellationRequested(() => resolve(null))))
  connection.onRequest('progress', async ({ token }: any) => {
    await connection.sendProgress(new rpc.ProgressType(), token, 1)
    await connection.sendProgress(new rpc.ProgressType(), token, 2)
    return null
  })
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-jsonrpc/node')
  rpc = module.createMessageConnection ? module : module.default
  const pair = connect()
  client = pair.a
  server = pair.b
  clientInput = pair.toClient
  client.onError(noop)
  addHandlers(server)
  server.listen()
  client.listen()
  longLivedToken = new rpc.CancellationTokenSource().token
}

const run = (cycle: () => Promise<unknown>): Scenario => ({ run: cycle })

// Answers like a server that drops an undefined result while it writes the JSON.
const invalidResponses = (): Scenario => {
  let connection: any
  return {
    setup() {
      const toServer = new PassThrough()
      const toClient = new PassThrough()
      const reader = new rpc.StreamMessageReader(toServer)
      const writer = new rpc.StreamMessageWriter(toClient)
      reader.listen(({ id }: any) => writer.write({ jsonrpc: '2.0', id, result: undefined }))
      connection = rpc.createMessageConnection(new rpc.StreamMessageReader(toClient), new rpc.StreamMessageWriter(toServer))
      connection.listen()
    },
    run: () => expectError(() => connection.sendRequest('shutdown')),
    teardown: () => connection.dispose(),
  }
}

const sharedArray = (): Scenario => {
  let pair: any
  return {
    setup() {
      // SharedArrayBuffer needs a transport without JSON.
      const options = {
        cancellationStrategy: { sender: new rpc.SharedArraySenderStrategy(), receiver: new rpc.SharedArrayReceiverStrategy() },
      }
      const create = (port: any) =>
        rpc.createMessageConnection(new rpc.PortMessageReader(port), new rpc.PortMessageWriter(port), undefined, options)
      const channel = new MessageChannel()
      pair = { a: create(channel.port1), b: create(channel.port2), channel }
      pair.b.onRequest('echo', (value: any) => value)
      pair.a.listen()
      pair.b.listen()
    },
    async run() {
      const source = new rpc.CancellationTokenSource()
      const response = pair.a.sendRequest('echo', { a: 1 }, source.token)
      source.cancel()
      await response
      source.dispose()
    },
    teardown() {
      pair.a.dispose()
      pair.b.dispose()
      pair.channel.port1.close()
    },
  }
}

export const scenarios: Record<string, Scenario> = {
  request: run(() => client.sendRequest('echo', { a: 1 })),
  'request-long-lived-token': run(() => client.sendRequest('echo', { a: 1 }, longLivedToken)),
  'request-error-long-lived-token': run(() => expectError(() => client.sendRequest('fail', longLivedToken))),
  'unknown-method': run(() => expectError(() => client.sendRequest('unknown', longLivedToken))),
  cancel: run(async () => {
    const source = new rpc.CancellationTokenSource()
    const response = client.sendRequest('wait', source.token)
    await client.sendRequest('echo', { a: 1 })
    source.cancel()
    await expectError(() => response)
  }),
  'cancel-queued': run(async () => {
    const source = new rpc.CancellationTokenSource()
    const response = client.sendRequest('wait', source.token)
    source.cancel()
    await expectError(() => response)
  }),
  // The response is not awaited, because it may never arrive.
  'cancel-queued-event': run(async () => {
    const source = new rpc.CancellationTokenSource()
    client.sendRequest('wait-for-event', source.token).catch(noop)
    source.cancel()
    await client.sendRequest('echo', { a: 1 })
  }),
  'cancel-before': run(() => expectError(() => client.sendRequest('wait', rpc.CancellationToken.Cancelled))),
  'cancel-after-response': run(async () => {
    const source = new rpc.CancellationTokenSource()
    await client.sendRequest('echo', { a: 1 }, source.token)
    source.cancel()
    await client.sendNotification('$/cancelRequest', { id: 1_000_000 })
    await client.sendRequest('echo', { a: 1 })
  }),
  progress: run(async () => {
    const token = `token-${Math.random()}`
    const progress = client.onProgress(new rpc.ProgressType(), token, noop)
    await client.sendRequest('progress', { token })
    progress.dispose()
  }),
  handlers: run(async () => {
    const method = `method-${Math.random()}`
    const disposables = [server.onRequest(method, () => 1), server.onNotification(method, noop)]
    await client.sendRequest(method)
    await client.sendNotification(method)
    await client.sendRequest('echo', { a: 1 })
    for (const disposable of disposables) disposable.dispose()
  }),
  'unhandled-notification': run(async () => {
    await client.sendNotification('unhandled', { a: 1 })
    await client.sendRequest('echo', { a: 1 })
  }),
  'dispose-while-pending': run(async () => {
    const { a, b, toServer, toClient } = connect()
    addHandlers(b)
    a.listen()
    b.listen()
    const response = a.sendRequest('wait', longLivedToken)
    await a.sendRequest('echo', { a: 1 })
    a.dispose()
    b.dispose()
    toServer.destroy()
    toClient.destroy()
    await expectError(() => response)
  }),
  'write-failure': run(async () => {
    const { a, b, toServer, toClient } = connect()
    a.listen()
    a.onError(noop)
    toServer.destroy()
    await expectError(() => a.sendRequest('echo', { a: 1 }, longLivedToken))
    a.dispose()
    b.dispose()
    toClient.destroy()
  }),
  'invalid-response': invalidResponses(),
  'shared-array-cancellation': sharedArray(),
  // Handlers are replaced and disposed in the other order, also for the star handlers.
  'replace-handlers-while-requests-run': run(async () => {
    const pending = expectError(() => client.sendRequest('slow', 1))
    const handlers = [0, 1].flatMap(() => [
      server.onRequest('slow', async () => {
        throw new Error('slow')
      }),
      server.onNotification('note', noop),
      server.onNotification(noop),
    ])
    for (const handler of handlers) handler.dispose()
    await client.sendNotification('note', 1)
    await pending
  }),
  // Another library prints to stdout between the messages.
  'text-between-messages': run(async () => {
    clientInput.write('Debugger attached.\r\n\r\n')
    await client.sendRequest('echo', 1)
    clientInput.write('done: yes\r\n\r\n')
    await client.sendRequest('echo', 2)
  }),
}
