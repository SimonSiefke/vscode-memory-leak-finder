import { PassThrough, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { expectError, ignoreError, longLivedSignal, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, mongodbPackages, startMongodb } from './helpers/databaseServers.ts'

export const packages = { mongodb: '8.0.0', ...mongodbPackages }

let mongodb: any
let port = 0
let closedPort = 0
let proxy: Awaited<ReturnType<typeof createProxy>>
let shared: any
let counter = 0

const create = (options: object = {}, address = port) =>
  new mongodb.MongoClient(`mongodb://127.0.0.1:${address}/?directConnection=true`, options)

const connect = (options?: object) => create(options).connect()

export const load = async (importPackage: (name: string) => Promise<any>) => {
  mongodb = await importPackage('mongodb')
  port = await startMongodb(importPackage)
  closedPort = await getFreePort()
  const admin = await connect()
  await admin.db('admin').command({ replSetInitiate: { _id: 'main', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } })
  while (!(await admin.db('admin').command({ hello: 1 })).isWritablePrimary) await new Promise((resolve) => setTimeout(resolve, 50))
  await admin.close()
  proxy = await createProxy(port)
  shared = await connect()
  const db = shared.db('test')
  await db.collection('numbers').insertMany(Array.from({ length: 500 }, (_, i) => ({ _id: i, n: i })))
  await db.collection('unique').insertOne({ _id: 1 })
  await db.createCollection('watched')
  await db.createCollection('capped', { capped: true, size: 100_000 })
  await db.collection('capped').insertOne({ a: 1 })
  const bucket = new mongodb.GridFSBucket(db, { chunkSizeBytes: 1024 })
  await pipeline(PassThrough.from([Buffer.alloc(300 * 1024)]), bucket.openUploadStreamWithId('many-chunks', 'many-chunks'))
  await pipeline(PassThrough.from([Buffer.alloc(10)]), bucket.openUploadStreamWithId('small', 'small'))
}

const numbers = (client: any) => client.db('test').collection('numbers')
const items = (client: any) => client.db('test').collection('items')
const bucketOf = (client: any) => new mongodb.GridFSBucket(client.db('test'))

const sink = () => new Writable({ objectMode: true, write: (_chunk, _encoding, done) => done() })

// The server created the cursor.
const started = (stream: any) => nextEvent(stream, 'resumeTokenChanged')

const breaking = async (iterable: AsyncIterable<unknown>) => {
  for await (const value of iterable) if (value) break
}

const operations: Record<string, (client: any) => Promise<unknown>> = {
  'insert-delete': async (client) => {
    const { insertedId } = await items(client).insertOne({ a: 1 })
    await items(client).deleteOne({ _id: insertedId })
  },
  update: (client) => items(client).updateOne({ _id: 'same' }, { $inc: { a: 1 } }, { upsert: true }),
  'bulk-write': (client) =>
    items(client).bulkWrite([{ insertOne: { document: { b: 1 } } }, { deleteMany: { filter: { b: 1 } } }], { ordered: true }),
  'bulk-write-error': (client) =>
    expectError(() =>
      client
        .db('test')
        .collection('unique')
        .bulkWrite([{ insertOne: { document: { _id: 1 } } }], { ordered: false }),
    ),
  'client-bulk-write': (client) =>
    client.bulkWrite([
      { name: 'insertOne', namespace: 'test.items', document: { _id: counter++ } },
      { name: 'deleteMany', namespace: 'test.items', filter: { _id: { $type: 'number' } } },
    ]),
  'find-one': (client) => numbers(client).findOne({ _id: 1 }),
  'find-one-signal': (client) => numbers(client).findOne({ _id: 1 }, { signal: longLivedSignal }),
  'duplicate-key-error': (client) => expectError(() => client.db('test').collection('unique').insertOne({ _id: 1 })),
  'command-error': (client) => expectError(() => client.db('test').command({ nope: 1 })),
  'count-documents': (client) => numbers(client).countDocuments({}, { signal: longLivedSignal }),
  distinct: (client) => numbers(client).distinct('n'),
  'find-to-array': (client) => numbers(client).find().toArray(),
  'find-to-array-signal': (client) => numbers(client).find({}, { signal: longLivedSignal }).toArray(),
  'find-invalid': (client) => expectError(() => numbers(client).find({ $nope: 1 }).toArray()),
  'find-invalid-signal': (client) => expectError(() => numbers(client).find({ $nope: 1 }, { signal: longLivedSignal }).toArray()),
  'find-iterate': async (client) => {
    for await (const value of numbers(client).find({}, { batchSize: 200 })) value.n
  },
  'find-iterate-break': (client) => breaking(numbers(client).find({}, { batchSize: 10 })),
  'find-iterate-break-signal': (client) => breaking(numbers(client).find({}, { batchSize: 10, signal: longLivedSignal })),
  'find-next-close': async (client) => {
    const cursor = numbers(client).find({}, { batchSize: 10 })
    await cursor.next()
    await cursor.close()
  },
  'find-close-unused': (client) => numbers(client).find().close(),
  'find-close-unused-signal': (client) => numbers(client).find({}, { signal: longLivedSignal }).close(),
  'find-limit-exhausted-next': async (client) => {
    const cursor = numbers(client).find().limit(1)
    await cursor.next()
  },
  'find-has-next': async (client) => {
    const cursor = numbers(client).find({ _id: 'missing' })
    await cursor.hasNext()
  },
  'find-explain': (client) => numbers(client).find().explain(),
  'find-count': (client) => numbers(client).find().count(),
  'aggregate-explain': (client) =>
    numbers(client)
      .aggregate([{ $match: { n: 1 } }])
      .explain(),
  'find-rewind': async (client) => {
    const cursor = numbers(client).find({}, { batchSize: 10 })
    await cursor.next()
    cursor.rewind()
    await cursor.toArray()
  },
  'find-clone': async (client) => {
    const cursor = numbers(client).find().limit(5)
    const clone = cursor.clone()
    await cursor.toArray()
    await clone.toArray()
  },
  'find-map-error': (client) =>
    expectError(() =>
      numbers(client)
        .find()
        .map(() => {
          throw new Error('stop')
        })
        .toArray(),
    ),
  'find-session': (client) =>
    client.withSession((session: any) => numbers(client).find({}, { session, batchSize: 10 }).limit(20).toArray()),
  'find-stream': (client) => pipeline(numbers(client).find().stream(), sink()),
  'find-stream-signal': (client) => pipeline(numbers(client).find({}, { signal: longLivedSignal }).stream(), sink()),
  'find-stream-break': (client) => breaking(numbers(client).find({}, { batchSize: 10 }).stream()),
  'find-stream-break-signal': (client) => breaking(numbers(client).find({}, { batchSize: 10, signal: longLivedSignal }).stream()),
  'find-stream-destroy': async (client) => {
    const stream = numbers(client).find({}, { batchSize: 10 }).stream()
    await nextEvent(stream, 'data')
    stream.destroy()
    await nextEvent(stream, 'close')
  },
  'find-stream-sink-error': (client) =>
    expectError(() =>
      pipeline(
        numbers(client).find({}, { batchSize: 10 }).stream(),
        new Writable({ objectMode: true, write: (_c, _e, done) => done(new Error('stop')) }),
      ),
    ),
  'find-abort': async (client) => {
    const controller = new AbortController()
    const cursor = numbers(client).find({}, { batchSize: 10, signal: controller.signal })
    await cursor.next()
    controller.abort()
    await expectError(() => cursor.next())
  },
  'find-abort-during-command': async (client) => {
    const controller = new AbortController()
    const pending = expectError(() => numbers(client).find({ $where: 'sleep(1) || true' }, { signal: controller.signal }).toArray())
    setTimeout(() => controller.abort(), 5)
    await pending
  },
  'find-max-time-exceeded': (client) =>
    expectError(() => numbers(client).find({ $where: 'sleep(10) || true' }, { maxTimeMS: 5 }).toArray()),
  aggregate: (client) =>
    numbers(client)
      .aggregate([{ $match: { n: { $lt: 10 } } }])
      .toArray(),
  'aggregate-break': (client) => breaking(numbers(client).aggregate([{ $match: {} }], { batchSize: 10 })),
  'aggregate-signal': (client) =>
    numbers(client)
      .aggregate([{ $match: {} }], { signal: longLivedSignal })
      .toArray(),
  'list-collections': (client) => client.db('test').listCollections().toArray(),
  'list-indexes': (client) => numbers(client).listIndexes().toArray(),
  'run-cursor-command': (client) => client.db('test').runCursorCommand({ find: 'numbers', batchSize: 10 }).toArray(),
  'tailable-cursor': async (client) => {
    const cursor = client.db('test').collection('capped').find({}, { tailable: true, awaitData: true, maxAwaitTimeMS: 10 })
    await cursor.next()
    await cursor.close()
  },
  'session-start-end': (client) => client.startSession().endSession(),
  'session-with-error': (client) => expectError(() => client.withSession(() => Promise.reject(new Error('stop')))),
  'transaction-commit': (client) =>
    client.withSession((session: any) =>
      session.withTransaction(() => items(client).updateOne({ _id: 'same' }, { $inc: { a: 1 } }, { session, upsert: true })),
    ),
  'transaction-abort': (client) =>
    client.withSession(async (session: any) => {
      session.startTransaction()
      await items(client).insertOne({ a: 1 }, { session })
      await session.abortTransaction()
    }),
  'transaction-callback-error': (client) =>
    expectError(() =>
      client.withSession((session: any) =>
        session.withTransaction(async () => {
          await items(client).insertOne({ a: 1 }, { session })
          throw new Error('stop')
        }),
      ),
    ),
  'transaction-ended-open': async (client) => {
    const session = client.startSession()
    session.startTransaction()
    await items(client).insertOne({ a: 1 }, { session })
    await session.endSession()
  },
  'transaction-cursor-open': (client) =>
    client.withSession(async (session: any) => {
      session.startTransaction()
      const cursor = numbers(client).find({}, { session, batchSize: 10 })
      await cursor.next()
      await cursor.close()
      await session.commitTransaction()
    }),
  'change-stream-iterate': async (client) => {
    const stream = client.db('test').collection('watched').watch()
    const change = stream.next()
    await started(stream)
    await client.db('test').collection('watched').insertOne({})
    await change
    await stream.close()
  },
  'change-stream-events': async (client) => {
    const stream = client.db('test').collection('watched').watch([], { maxAwaitTimeMS: 20 })
    const change = nextEvent(stream, 'change')
    await started(stream)
    await client.db('test').collection('watched').insertOne({})
    await change
    await stream.close()
  },
  'change-stream-listener-removed': async (client) => {
    const stream = client.watch([], { maxAwaitTimeMS: 20 })
    const listener = () => {}
    stream.on('change', listener)
    await started(stream)
    stream.off('change', listener)
    await stream.close()
  },
  'change-stream-close-unused': (client) => client.db('test').watch().close(),
  'change-stream-close-pending': async (client) => {
    const stream = client.db('test').watch([], { maxAwaitTimeMS: 20 })
    const pending = expectError(() => stream.next())
    await started(stream)
    await stream.close()
    await pending
  },
  'change-stream-try-next': async (client) => {
    const stream = client.db('test').watch([], { maxAwaitTimeMS: 5 })
    await stream.tryNext()
    await stream.close()
  },
  'change-stream-invalid': async (client) => {
    const stream = client.db('test').watch([{ $nope: 1 }])
    await expectError(() => stream.next())
    await stream.close()
  },
  'gridfs-upload-download-delete': async (client) => {
    const bucket = bucketOf(client)
    const upload = bucket.openUploadStream('file')
    await pipeline(PassThrough.from([Buffer.from('content')]), upload)
    await pipeline(bucket.openDownloadStream(upload.id), sink())
    await bucket.delete(upload.id)
  },
  'gridfs-upload-abort': async (client) => {
    const upload = bucketOf(client).openUploadStream('file')
    upload.on('error', noop)
    upload.write('content')
    await upload.abort()
  },
  'gridfs-upload-destroy': async (client) => {
    const upload = bucketOf(client).openUploadStream('file')
    upload.on('error', noop)
    upload.write('content')
    upload.destroy()
    await nextEvent(upload, 'close')
  },
  'gridfs-download': (client) => pipeline(bucketOf(client).openDownloadStream('many-chunks'), sink()),
  'gridfs-download-range': (client) => pipeline(bucketOf(client).openDownloadStream('many-chunks', { start: 1500, end: 5000 }), sink()),
  'gridfs-download-missing': (client) => expectError(() => pipeline(bucketOf(client).openDownloadStream('missing'), sink())),
  'gridfs-download-break': (client) => breaking(bucketOf(client).openDownloadStream('many-chunks')),
  'gridfs-download-break-small': (client) => breaking(bucketOf(client).openDownloadStream('small')),
  'gridfs-download-sink-error': (client) =>
    expectError(() =>
      pipeline(
        bucketOf(client).openDownloadStream('many-chunks'),
        new Writable({ write: (_chunk, _encoding, done) => done(new Error('stop')) }),
      ),
    ),
  'gridfs-download-destroy': async (client) => {
    const stream = bucketOf(client).openDownloadStream('many-chunks')
    await nextEvent(stream, 'data')
    stream.destroy()
    await nextEvent(stream, 'close')
  },
  'gridfs-download-abort': async (client) => {
    const stream = bucketOf(client).openDownloadStream('many-chunks')
    await nextEvent(stream, 'data')
    await stream.abort()
  },
  'gridfs-find': (client) => bucketOf(client).find({ filename: 'small' }).toArray(),
}

export const scenarios: Record<string, Scenario> = {}

for (const [operation, run] of Object.entries(operations)) scenarios[`shared-${operation}`] = { run: () => run(shared) }

const cycled = [
  'insert-delete',
  'find-iterate-break',
  'find-stream-break-signal',
  'transaction-commit',
  'transaction-ended-open',
  'change-stream-events',
  'gridfs-download-break',
  'find-explain',
]
const clientOptions: Record<string, object> = {
  default: {},
  'monitor-commands': { monitorCommands: true },
  'min-pool-size': { minPoolSize: 2, maxPoolSize: 5, maxIdleTimeMS: 60_000 },
  zlib: { compressors: ['zlib'] },
  'polling-monitor': { serverMonitoringMode: 'poll', heartbeatFrequencyMS: 500 },
}
for (const [option, options] of Object.entries(clientOptions)) {
  for (const operation of option === 'default' ? cycled : ['insert-delete', 'find-iterate-break']) {
    scenarios[`cycle-${option}-${operation}`] = {
      run: async () => {
        const client = await connect(options)
        await operations[operation](client)
        await client.close()
      },
    }
  }
}

const others: Record<string, () => Promise<unknown>> = {
  'never-connected': async () => void create(),
  'never-connected-close': () => create().close(),
  'implicit-connect': async () => {
    const client = create()
    await numbers(client).findOne({ _id: 1 })
    await client.close()
  },
  'connect-concurrently': async () => {
    const client = create()
    await Promise.all([client.connect(), client.connect(), numbers(client).findOne()])
    await client.close()
  },
  'connect-refused': async () => {
    const client = create({ serverSelectionTimeoutMS: 20 }, closedPort)
    await expectError(() => client.connect())
    await client.close()
  },
  'connect-hanging-server': async () => {
    proxy.setForwarding(false)
    const client = create({ serverSelectionTimeoutMS: 20, connectTimeoutMS: 20 }, proxy.port)
    await expectError(() => client.connect())
    await client.close()
    proxy.setForwarding(true)
  },
  'close-with-open-cursor': async () => {
    const client = await connect()
    await numbers(client).find({}, { batchSize: 10 }).next()
    await client.close()
  },
  'close-with-open-session': async () => {
    const client = await connect()
    client.startSession()
    await client.close()
  },
  'close-with-open-change-stream': async () => {
    const client = await connect()
    const stream = client.db('test').watch([], { maxAwaitTimeMS: 20 })
    stream.on('error', noop)
    stream.on('change', noop)
    await started(stream)
    await client.close()
  },
  'close-during-operation': async () => {
    const client = await connect()
    const pending = ignoreError(() => numbers(client).find({ $where: 'sleep(1) || true' }).toArray())
    await new Promise((resolve) => setTimeout(resolve, 5))
    await client.close()
    await pending
  },
  'connect-again-after-close': async () => {
    const client = await connect()
    await client.close()
    await client.connect()
    await client.close()
  },
  'listeners-on-events': async () => {
    const client = create({ monitorCommands: true })
    for (const event of ['commandStarted', 'commandSucceeded', 'connectionReady', 'serverHeartbeatSucceeded', 'topologyClosed'])
      client.on(event, noop)
    await numbers(client).findOne()
    await client.close()
  },
}
for (const [name, run] of Object.entries(others)) scenarios[`cycle-${name}`] = { run }

const reconnects: Record<string, (client: any) => Promise<unknown>> = {
  'idle-connection-lost': async (client) => {
    await numbers(client).findOne()
    proxy.cut()
    await numbers(client).findOne()
  },
  'during-find': async (client) => {
    const pending = ignoreError(() => numbers(client).find({ $where: 'sleep(1) || true' }).limit(50).toArray())
    await new Promise((resolve) => setTimeout(resolve, 5))
    proxy.cut()
    await pending
  },
  'with-open-cursor': async (client) => {
    const cursor = numbers(client).find({}, { batchSize: 10 })
    await cursor.next()
    proxy.cut()
    await ignoreError(() => cursor.toArray())
    await cursor.close()
  },
  'change-stream-resumed': async (client) => {
    const stream = client.db('test').watch([], { maxAwaitTimeMS: 20 })
    stream.on('error', noop)
    stream.on('change', noop)
    await started(stream)
    const { cursor } = stream
    proxy.cut()
    while (stream.cursor === cursor) await nextEvent(stream, 'resumeTokenChanged')
    await stream.close()
  },
}
for (const [name, run] of Object.entries(reconnects)) {
  let client: any
  scenarios[`reconnect-${name}`] = {
    setup: async () => void (client = await create({ heartbeatFrequencyMS: 500 }, proxy.port).connect()),
    run: () => run(client),
  }
}
let limited: any
Object.assign(scenarios, {
  'shared-wait-queue-timeout': {
    setup: async () => void (limited = await connect({ maxPoolSize: 1, waitQueueTimeoutMS: 5 })),
    run: async () => {
      const pending = numbers(limited).find({ $where: 'sleep(1) || true' }).limit(30).toArray()
      await new Promise((resolve) => setTimeout(resolve, 5))
      await expectError(() => numbers(limited).findOne({}, { signal: longLivedSignal }))
      await pending
    },
  },
} satisfies Record<string, Scenario>)
