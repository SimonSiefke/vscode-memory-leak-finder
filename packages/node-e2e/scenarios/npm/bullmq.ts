import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expectError, ignoreError, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, redisPackages, startRedis } from './helpers/databaseServers.ts'

export const packages = { bullmq: '6.9.0', ioredis: '6.2.0', redis: '6.4.0', ...redisPackages }

let bullmq: any
let redis: any
let port = 0
let closedPort = 0
let proxy: Awaited<ReturnType<typeof createProxy>>
let sharedConnection: any
let sharedNodeRedis: any
let sharedQueue: any
let sharedEvents: any
let sharedWorker: any
let sharedFlow: any
let processorFile = ''

const connection = () => ({ host: '127.0.0.1', port })

const proxied = () => ({ host: '127.0.0.1', port: proxy.port, retryStrategy: () => 1 })

// A few finished jobs are kept, waitUntilFinished() rejects when the job was already removed.
const clean = { removeOnComplete: 100, removeOnFail: 100 }

const createQueue = (options: object = {}, name = 'queue') =>
  new bullmq.Queue(name, { connection: connection(), defaultJobOptions: clean, ...options }).on('error', noop)

const createEvents = (options: object = {}, name = 'queue') =>
  new bullmq.QueueEvents(name, { connection: connection(), ...options }).on('error', noop)

const createWorker = (processor: unknown, options: object = {}, name = 'queue') =>
  new bullmq.Worker(name, processor, { connection: connection(), ...options }).on('error', noop)

const shared: Record<string, Scenario['run']> = {}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  bullmq = await importPackage('bullmq')
  redis = await importPackage('redis')
  const { default: Redis } = await importPackage('ioredis')
  port = await startRedis('--maxmemory-policy', 'noeviction')
  closedPort = await getFreePort()
  proxy = await createProxy(port)
  processorFile = resolve('processor.cjs')
  writeFileSync(
    processorFile,
    `module.exports = async (job) => {
  await job.updateProgress(1)
  if (job.data.fail) throw new Error('expected')
  return job.data
}`,
  )
  sharedConnection = new Redis({ ...connection(), maxRetriesPerRequest: null })
  sharedNodeRedis = await redis.createClient({ socket: connection() }).on('error', noop).connect()
  sharedQueue = createQueue({}, 'shared')
  sharedEvents = createEvents({}, 'shared')
  sharedWorker = createWorker(processShared, { concurrency: 10 }, 'shared')
  sharedFlow = new bullmq.FlowProducer({ connection: connection() })
  await Promise.all([sharedQueue, sharedEvents, sharedWorker].map((item) => item.waitUntilReady()))
}

const processShared = async (job: any, token: string) => {
  const { type, attempts = 1 } = job.data
  if (type === 'fail' || (type === 'retry' && job.attemptsMade < attempts)) throw new Error('expected')
  if (type === 'unrecoverable') throw new bullmq.UnrecoverableError('expected')
  if (type === 'progress') await job.updateProgress({ percent: 50 })
  if (type === 'log') await job.log('line')
  if (type === 'update') await job.updateData({ type: 'updated' })
  if (type === 'delay' && !job.data.delayed) {
    await job.updateData({ ...job.data, delayed: true })
    await job.moveToDelayed(Date.now() + 2, token)
    throw new bullmq.DelayedError()
  }
  return job.data
}

/** A processor that runs until it is released. */
const createHangingProcessor = () => {
  let release = noop
  let start = noop
  const started = new Promise<void>((resolve) => (start = resolve))
  const processor = () =>
    new Promise<void>((resolve) => {
      release = resolve
      start()
    })
  return { processor, started, release: () => release() }
}

let counter = 0

const addShared = (data: object, options: object = {}) => sharedQueue.add('job', data, options)

const processed = async (data: object, options?: object) => {
  const job = await addShared(data, options)
  await job.waitUntilFinished(sharedEvents)
}

const failed = async (data: object, options?: object) => {
  const job = await addShared(data, options)
  await expectError(() => job.waitUntilFinished(sharedEvents))
}

Object.assign(shared, {
  job: () => processed({}),
  'job-failed': () => failed({ type: 'fail' }),
  'job-retried': () => processed({ type: 'retry' }, { attempts: 3 }),
  'job-retried-backoff': () => processed({ type: 'retry' }, { attempts: 3, backoff: { type: 'fixed', delay: 1 } }),
  'job-retries-exhausted': () => failed({ type: 'fail' }, { attempts: 3 }),
  'job-unrecoverable': () => failed({ type: 'unrecoverable' }, { attempts: 3 }),
  'job-delayed': () => processed({}, { delay: 2 }),
  'job-priority': () => processed({}, { priority: 5 }),
  'job-lifo': () => processed({}, { lifo: true }),
  'job-progress': () => processed({ type: 'progress' }),
  'job-log': () => processed({ type: 'log' }),
  'job-update-data': () => processed({ type: 'update' }),
  'job-moved-to-delayed': () => processed({ type: 'delay' }),
  'job-custom-id': () => processed({}, { jobId: `custom-${counter++}` }),
  'job-deduplicated': async () => {
    const options = { deduplication: { id: 'same' }, delay: 60_000 }
    const first = await addShared({}, options)
    const second = await addShared({}, options)
    if (first.id !== second.id) throw new Error('Expected the same job')
    await first.remove()
    await sharedQueue.removeDeduplicationKey('same')
  },
  'job-removed-before-processing': async () => {
    const job = await addShared({}, { delay: 60_000 })
    await job.remove()
  },
  'job-promoted': async () => {
    const job = await addShared({}, { delay: 60_000 })
    await job.promote()
    await job.waitUntilFinished(sharedEvents)
  },
  'job-wait-timeout': async () => {
    const job = await addShared({}, { delay: 60_000 })
    await expectError(() => job.waitUntilFinished(sharedEvents, 1))
    await job.remove()
  },
  'job-wait-already-finished': async () => {
    const job = await addShared({}, { removeOnComplete: false })
    await job.waitUntilFinished(sharedEvents)
    await job.waitUntilFinished(sharedEvents)
    await job.remove()
  },
  'bulk-jobs': async () => {
    const jobs = await sharedQueue.addBulk(Array.from({ length: 20 }, () => ({ name: 'job', data: {}, opts: clean })))
    await Promise.all(jobs.map((job: any) => job.waitUntilFinished(sharedEvents)))
  },
  flow: async () => {
    const child = () => ({ name: 'job', queueName: 'shared', data: {}, opts: clean })
    const { job } = await sharedFlow.add({ ...child(), children: [child(), child()] })
    await job.waitUntilFinished(sharedEvents)
  },
  'flow-child-fails': async () => {
    const { job } = await sharedFlow.add({
      name: 'job',
      queueName: 'shared',
      opts: clean,
      children: [{ name: 'job', queueName: 'shared', data: { type: 'fail' }, opts: { ...clean, failParentOnFailure: true } }],
    })
    await expectError(() => job.waitUntilFinished(sharedEvents))
  },
  'job-scheduler': async () => {
    await sharedQueue.upsertJobScheduler('scheduler', { every: 60_000, offset: 30_000 }, { name: 'job', opts: clean })
    await sharedQueue.getJobSchedulers()
    await sharedQueue.removeJobScheduler('scheduler')
  },
  getters: async () => {
    await sharedQueue.getJobCounts()
    await sharedQueue.getWaiting()
    await sharedQueue.getMetrics('completed')
    await sharedQueue.getWorkers()
    await sharedQueue.isPaused()
  },
  'pause-resume-worker': async () => {
    await sharedWorker.pause()
    sharedWorker.resume()
    await processed({})
  },
  'pause-resume-queue': async () => {
    await sharedQueue.pause()
    const job = await addShared({})
    await sharedQueue.resume()
    await job.waitUntilFinished(sharedEvents)
  },
  'job-invalid': async () => {
    await expectError(() => sharedQueue.add('job', {}, { jobId: '1' }))
    await expectError(() => sharedQueue.add('job', {}, { delay: 1, repeat: { every: 1 } }).then(() => Promise.reject(new Error())))
  },
  'queue-closed-while-waiting-for-job': async () => {
    const queue = createQueue({}, 'shared')
    const job = await queue.add('job', {}, { delay: 60_000 })
    const waiting = job.waitUntilFinished(sharedEvents)
    waiting.catch(noop)
    await sharedEvents.waitUntilReady()
    await queue.getJobCounts()
    await queue.close()
    await sharedQueue.remove(job.id)
  },
})

const run = async (options: object, processor: unknown, data: object, jobOptions: object, end: (worker: any) => unknown) => {
  const name = `queue-${counter++}`
  const queue = createQueue(options, name)
  const worker = createWorker(processor, options, name)
  const finished = Promise.race([nextEvent(worker, 'completed'), nextEvent(worker, 'failed')])
  await queue.add('job', data, jobOptions)
  await finished
  await end(worker)
  await queue.obliterate({ force: true })
  await queue.close()
}

const closeWorker = (worker: any) => worker.close()

const scenario = (run: Scenario['run']): Scenario => ({ run })

export const scenarios: Record<string, Scenario> = {}

for (const [name, runShared] of Object.entries(shared)) scenarios[`shared-${name}`] = scenario(runShared)

Object.assign(scenarios, {
  queue: scenario(async () => {
    const queue = createQueue()
    await queue.waitUntilReady()
    await queue.close()
  }),
  'queue-closed-immediately': scenario(async () => {
    const queue = createQueue()
    await queue.close()
  }),
  'queue-disconnect': scenario(async () => {
    const queue = createQueue()
    await queue.waitUntilReady()
    await queue.disconnect()
    await queue.close()
  }),
  'queue-shared-connection': scenario(async () => {
    const queue = createQueue({ connection: sharedConnection })
    await queue.getJobCounts()
    await queue.close()
  }),
  'queue-shared-node-redis-connection': scenario(async () => {
    const queue = createQueue({ connection: sharedNodeRedis })
    await queue.getJobCounts()
    await queue.close()
  }),
  'queue-own-node-redis-connection': scenario(async () => {
    const client = redis.createClient({ socket: connection() }).on('error', noop)
    const queue = createQueue({ connection: client })
    await queue.getJobCounts()
    await queue.close()
    if (client.isOpen) await client.close()
  }),
  'queue-connect-failed': scenario(async () => {
    const queue = createQueue({ connection: { host: '127.0.0.1', port: closedPort, retryStrategy: null } })
    await ignoreError(() => queue.waitUntilReady())
    await queue.close()
  }),
  'queue-connection-lost': scenario(async () => {
    const queue = createQueue({ connection: proxied() })
    await queue.getJobCounts()
    proxy.cut()
    await queue.getJobCounts()
    await queue.close()
  }),
  'queue-events': scenario(async () => {
    const events = createEvents()
    await events.waitUntilReady()
    await events.close()
  }),
  'queue-events-closed-immediately': scenario(async () => {
    const events = createEvents()
    await events.close()
  }),
  'queue-events-shared-connection': scenario(async () => {
    const events = createEvents({ connection: sharedConnection })
    await events.waitUntilReady()
    await events.close()
  }),
  'queue-events-shared-node-redis-connection': scenario(async () => {
    const events = createEvents({ connection: sharedNodeRedis })
    await events.waitUntilReady()
    await events.close()
  }),
  'queue-events-producer': scenario(async () => {
    const producer = new bullmq.QueueEventsProducer('queue', { connection: connection() })
    await producer.publishEvent({ eventName: 'custom', value: 'a' })
    await producer.close()
  }),
  'flow-producer': scenario(async () => {
    const flow = new bullmq.FlowProducer({ connection: connection() }).on('error', noop)
    await flow.waitUntilReady()
    await flow.close()
  }),
  'flow-producer-shared-connection': scenario(async () => {
    const flow = new bullmq.FlowProducer({ connection: sharedConnection }).on('error', noop)
    await flow.waitUntilReady()
    await flow.close()
  }),
  'flow-producer-shared-node-redis-connection': scenario(async () => {
    const flow = new bullmq.FlowProducer({ connection: sharedNodeRedis }).on('error', noop)
    await flow.waitUntilReady()
    await flow.close()
  }),
  worker: scenario(() => run({}, async () => 1, {}, {}, closeWorker)),
  'worker-idle': scenario(async () => {
    const worker = createWorker(noop)
    await worker.waitUntilReady()
    await worker.close()
  }),
  'worker-closed-immediately': scenario(async () => {
    const worker = createWorker(noop)
    await worker.close()
  }),
  'worker-no-autorun': scenario(async () => {
    const worker = createWorker(noop, { autorun: false })
    await worker.waitUntilReady()
    await worker.close()
  }),
  'worker-force-close': scenario(() =>
    run(
      {},
      async () => 1,
      {},
      {},
      (worker) => worker.close(true),
    ),
  ),
  'worker-job-fails': scenario(() => run({}, () => Promise.reject(new Error('expected')), {}, {}, closeWorker)),
  'worker-shared-connection': scenario(() => run({ connection: sharedConnection }, async () => 1, {}, {}, closeWorker)),
  'worker-shared-node-redis-connection': scenario(() => run({ connection: sharedNodeRedis }, async () => 1, {}, {}, closeWorker)),
  'worker-concurrency': scenario(() => run({ concurrency: 10 }, async () => 1, {}, {}, closeWorker)),
  'worker-rate-limited': scenario(() => run({ limiter: { max: 1, duration: 10 } }, async () => 1, {}, {}, closeWorker)),
  'worker-metrics': scenario(() => run({ metrics: { maxDataPoints: 10 } }, async () => 1, {}, {}, closeWorker)),
  'worker-closed-while-processing': scenario(async () => {
    const name = `queue-${counter++}`
    const queue = createQueue({}, name)
    const { processor, started, release } = createHangingProcessor()
    const worker = createWorker(processor, {}, name)
    await queue.add('job', {})
    await started
    const closing = worker.close()
    release()
    await closing
    await queue.obliterate({ force: true })
    await queue.close()
  }),
  'worker-force-closed-while-processing': scenario(async () => {
    const name = `queue-${counter++}`
    const queue = createQueue({}, name)
    const { processor, started, release } = createHangingProcessor()
    const worker = createWorker(processor, {}, name)
    await queue.add('job', {})
    await started
    await worker.close(true)
    release()
    await queue.obliterate({ force: true })
    await queue.close()
  }),
  'worker-job-cancelled': scenario(async () => {
    const name = `queue-${counter++}`
    const queue = createQueue({}, name)
    let start = noop
    const started = new Promise<void>((resolve) => (start = resolve))
    const process = (_job: any, _token: string, signal: AbortSignal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true })
        start()
      })
    const worker = createWorker(process, {}, name)
    const failed = nextEvent(worker, 'failed')
    const job = await queue.add('job', {})
    await started
    worker.cancelJob(job.id)
    await failed
    await worker.close()
    await queue.close()
  }),
  'worker-stalled-job': scenario(async () => {
    const name = `queue-${counter++}`
    const queue = createQueue({}, name)
    const stuck = createWorker(() => new Promise(noop), { lockDuration: 1, skipLockRenewal: true, skipStalledCheck: true }, name)
    const active = nextEvent(stuck, 'active')
    await queue.add('job', {})
    await active
    await stuck.close(true)
    const worker = createWorker(async () => 1, { stalledInterval: 5 }, name)
    await nextEvent(worker, 'completed')
    await worker.close()
    await queue.obliterate({ force: true })
    await queue.close()
  }),
  'worker-connection-lost': scenario(async () => {
    const name = `queue-${counter++}`
    const queue = createQueue({}, name)
    const worker = createWorker(async () => 1, { connection: proxied(), runRetryDelay: 1 }, name)
    await worker.waitUntilReady()
    const reconnected = nextEvent(worker, 'ready')
    proxy.cut()
    await reconnected
    const completed = nextEvent(worker, 'completed')
    await queue.add('job', {})
    await completed
    await worker.close()
    await queue.close()
  }),
  'worker-connect-failed': scenario(async () => {
    const worker = createWorker(noop, { connection: { host: '127.0.0.1', port: closedPort, retryStrategy: null }, runRetryDelay: 1 })
    await ignoreError(() => worker.waitUntilReady())
    await worker.close(true)
  }),
  'worker-sandboxed-thread': scenario(() => run({ useWorkerThreads: true }, processorFile, {}, {}, closeWorker)),
  'worker-sandboxed-thread-job-fails': scenario(() => run({ useWorkerThreads: true }, processorFile, { fail: true }, {}, closeWorker)),
  'worker-sandboxed-process': scenario(() => run({}, processorFile, {}, {}, closeWorker)),
  'worker-sandboxed-process-job-fails': scenario(() => run({}, processorFile, { fail: true }, {}, closeWorker)),
})
