import { existsSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { expectError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-jsonrpc': '10.0.2' }

let rpc: any
let id = 0

const connect = (serverOptions?: any, clientOptions?: any) => {
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  const client = rpc.createMessageConnection(
    new rpc.StreamMessageReader(toClient),
    new rpc.StreamMessageWriter(toServer),
    undefined,
    clientOptions,
  )
  const server = rpc.createMessageConnection(
    new rpc.StreamMessageReader(toServer),
    new rpc.StreamMessageWriter(toClient),
    undefined,
    serverOptions,
  )
  for (const connection of [client, server]) connection.onError(noop)
  return { client, server, toServer, toClient }
}

const untilCancelled = (token: any) =>
  new Promise((_, reject) => {
    const cancel = () => reject(new rpc.ResponseError(-32800, 'cancelled'))
    if (token.isCancellationRequested) cancel()
    else token.onCancellationRequested(cancel)
  })

const addHandlers = (connection: any) => {
  connection.onRequest('echo', (value: any) => value)
  connection.onRequest('wait', untilCancelled)
  // For tokens without an event, such as those of the cancellation with files.
  connection.onRequest('poll', async (token: any) => {
    while (!token.isCancellationRequested) await new Promise((resolve) => setTimeout(resolve, 1))
    return null
  })
  // Sends some partial results and then fails or waits for the cancellation.
  connection.onRequest('partial', async ({ token, fail }: any, cancellation: any) => {
    await connection.sendProgress(new rpc.ProgressType(), token, [1])
    await connection.sendProgress(new rpc.ProgressType(), token, [2])
    if (fail) throw new Error('partial')
    return untilCancelled(cancellation)
  })
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-jsonrpc/node')
  rpc = module.createMessageConnection ? module : module.default
}

// Two connections that stay, with cycles on top of them.
const longLived = (
  cycle: (pair: ReturnType<typeof connect>) => Promise<unknown>,
  serverOptions?: () => any,
  clientOptions?: () => any,
): Scenario => {
  let pair: ReturnType<typeof connect>
  return {
    setup() {
      pair = connect(serverOptions?.(), clientOptions?.())
      addHandlers(pair.server)
      pair.server.listen()
      pair.client.listen()
    },
    run: () => cycle(pair),
    teardown() {
      pair.client.dispose()
      pair.server.dispose()
    },
  }
}

const cancelAfter = async (request: (token: any) => Promise<unknown>, turns: number) => {
  const source = new rpc.CancellationTokenSource()
  const result = expectError(() => request(source.token))
  for (let i = 0; i < turns; i++) await new Promise((resolve) => setImmediate(resolve))
  source.cancel()
  await result
  source.dispose()
}

const cancelRunning = async ({ client }: any) => {
  const source = new rpc.CancellationTokenSource()
  const response = client.sendRequest('poll', source.token)
  await client.sendRequest('echo', 1)
  source.cancel()
  await response
  source.dispose()
}

const cancelQueued = ({ client }: any) => cancelAfter((token) => client.sendRequest('wait', token), 0)

const partial = async (client: any, fail: boolean) => {
  const token = `partial-${id++}`
  const progress = client.onProgress(new rpc.ProgressType(), token, noop)
  const request = (cancellation?: any) => client.sendRequest('partial', { token, fail }, cancellation)
  if (fail) await expectError(() => request())
  else await cancelAfter(request, 5)
  progress.dispose()
}

const passOn = () => ({
  messageStrategy: {
    handleMessage: (message: any, next: any) => next(message),
    handleOutgoingMessage: (message: any, next: any) => next(message),
  },
})

// The way pyright and others cancel: the sender creates a file, the receiver looks for it.
const fileCancellation = (): Scenario => {
  let folder: string
  const file = (id: any) => join(folder, String(id))
  const createCancellationTokenSource = (id: any) => ({
    token: {
      get isCancellationRequested() {
        return existsSync(file(id))
      },
      onCancellationRequested: () => ({ dispose: noop }),
    },
    cancel: noop,
    dispose: noop,
  })
  const sender = {
    sendCancellation: async (_: any, id: any) => writeFileSync(file(id), ''),
    cleanup(id: any) {
      try {
        unlinkSync(file(id))
      } catch {}
    },
  }
  const options = () => ({ cancellationStrategy: { receiver: { createCancellationTokenSource }, sender } })
  const { setup, run, teardown } = longLived(
    async (pair) => {
      await cancelRunning(pair)
      await expectError(() => pair.client.sendRequest('wait', rpc.CancellationToken.Cancelled))
      const files = readdirSync(folder)
      if (files.length) throw new Error(`Cancellation files are left: ${files}`)
    },
    options,
    options,
  )
  return {
    async setup() {
      folder = mkdtempSync(join(tmpdir(), 'rpc-cancel-'))
      await setup?.()
    },
    run,
    async teardown() {
      await teardown?.()
      rmSync(folder, { recursive: true })
    },
  }
}

export const scenarios: Record<string, Scenario> = {
  'partial-results-then-error': longLived(({ client }) => partial(client, true)),
  'partial-results-then-cancel': longLived(({ client }) => partial(client, false)),
  // One request runs at a time, so most of the others are cancelled while they wait in the queue.
  'cancel-many-with-limited-parallelism': longLived(
    async ({ client }) => {
      await Promise.all([0, 1, 2, 5].map((turns) => cancelAfter((token) => client.sendRequest('wait', token), turns)))
      await client.sendRequest('echo', 1)
    },
    () => ({ maxParallelism: 1 }),
  ),
  // The hook answers itself and drops the cancellation of the request.
  'incoming-hook-drops-cancellation': longLived(
    async ({ client }) => {
      const source = new rpc.CancellationTokenSource()
      const request = client.sendRequest('echo', 1, source.token)
      source.cancel()
      await request
      source.dispose()
    },
    () => ({
      messageStrategy: {
        handleIncomingMessage: (message: any, next: any) => (message.method === '$/cancelRequest' ? undefined : next(message)),
      },
    }),
  ),
  'cancel-with-shared-array-and-error': longLived(
    async ({ client }) => {
      const source = new rpc.CancellationTokenSource()
      const token = `shared-${id++}`
      const request = expectError(() => client.sendRequest('partial', { token, fail: true }, source.token))
      source.cancel()
      await request
      source.dispose()
      await client.sendRequest('echo', 1)
    },
    undefined,
    () => ({ cancellationStrategy: { receiver: rpc.CancellationReceiverStrategy.Message, sender: new rpc.SharedArraySenderStrategy() } }),
  ),
  'file-cancellation': fileCancellation(),
  'cancel-undispatched': longLived(cancelQueued, () => ({
    connectionStrategy: { cancelUndispatched: ({ id }: any) => ({ jsonrpc: '2.0', id, error: { code: -32800, message: 'cancelled' } }) },
  })),
  'message-strategy': longLived(
    async (pair) => {
      await cancelRunning(pair)
      await cancelQueued(pair)
    },
    passOn,
    passOn,
  ),
}
