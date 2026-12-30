import { expectError, ignoreError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { getFreePort } from './helpers/databaseServers.ts'
import { createKafkaBroker } from './helpers/kafkaBroker.ts'

export const packages = { kafkajs: '2.2.4' }

const errorCodes = {
  unknownTopic: 3,
  leaderNotAvailable: 5,
  notLeader: 6,
  coordinatorNotAvailable: 15,
  unknownMember: 25,
  rebalanceInProgress: 27,
  topicExists: 36,
  saslFailed: 58,
}

let kafkajs: any
let broker: Awaited<ReturnType<typeof createKafkaBroker>>
let closedPort = 0
let shared: any
let sharedProducer: any
let sharedAdmin: any
let counter = 0

const retry = { initialRetryTime: 1, maxRetryTime: 2, retries: 3 }

const createKafka = (options: object = {}) =>
  new kafkajs.Kafka({ clientId: 'app', brokers: [`127.0.0.1:${broker.port}`], logLevel: kafkajs.logLevel.NOTHING, retry, ...options })

const unreachable = () => ({ brokers: [`127.0.0.1:${closedPort}`] })

export const load = async (importPackage: (name: string) => Promise<any>) => {
  process.env.KAFKAJS_NO_PARTITIONER_WARNING = '1'
  kafkajs = await importPackage('kafkajs')
  broker = await createKafkaBroker()
  closedPort = await getFreePort()
  shared = createKafka()
  sharedProducer = shared.producer()
  await sharedProducer.connect()
  sharedAdmin = shared.admin()
  await sharedAdmin.connect()
}

const eventOf = (client: any, name: string) =>
  new Promise<any>((resolve) => {
    const remove = client.on(name, (event: any) => {
      remove()
      resolve(event)
    })
  })

const send = (producer: any, options: object = {}) =>
  producer.send({ topic: 'topic', messages: [{ key: 'key', value: 'value' }, { value: 'second' }], ...options })

const withProducer = async (options: object, use: (producer: any) => unknown) => {
  const producer = shared.producer(options)
  await producer.connect()
  await use(producer)
  await producer.disconnect()
}

const withAdmin = async (use: (admin: any) => unknown) => {
  const admin = shared.admin()
  await admin.connect()
  await use(admin)
  await admin.disconnect()
}

const createConsumer = (options: object = {}, kafka = shared) =>
  kafka.consumer({ groupId: `group-${counter++}`, maxWaitTimeInMs: 2, heartbeatInterval: 1, ...options })

/** Runs until the first message was handled. */
const consume = async (consumer: any, runOptions: object = {}, handle: (payload: any) => unknown = noop) => {
  let received = noop
  const first = new Promise<void>((resolve) => (received = resolve))
  const handler = async (payload: any) => {
    await handle(payload)
    received()
  }
  await consumer.connect()
  await consumer.subscribe({ topic: 'topic', fromBeginning: true })
  await send(sharedProducer)
  await consumer.run('eachBatch' in runOptions ? { ...runOptions, eachBatch: handler } : { ...runOptions, eachMessage: handler })
  await first
}

const scenario = (run: Scenario['run']): Scenario => ({
  async run() {
    try {
      await run()
    } finally {
      broker.reset()
    }
  },
})

const producerUses: Record<string, (producer: any) => unknown> = {
  send: (producer) => send(producer),
  'send-acks-0': (producer) => send(producer, { acks: 0 }),
  'send-gzip': (producer) => send(producer, { compression: kafkajs.CompressionTypes.GZIP }),
  'send-many': (producer) => Promise.all(Array.from({ length: 10 }, () => send(producer))),
  'send-batch': (producer) => producer.sendBatch({ topicMessages: [{ topic: 'topic', messages: [{ value: 'a' }] }] }),
  'send-invalid': (producer) => expectError(() => producer.send({ topic: 'topic', messages: [{ value: undefined }] })),
  'send-error-retried': (producer) => {
    broker.fail('produce', errorCodes.notLeader)
    return send(producer)
  },
  'send-errors-exhausted': async (producer) => {
    broker.fail('produce', errorCodes.notLeader, 100)
    await expectError(() => send(producer))
    broker.reset()
  },
  'send-leader-not-available': (producer) => {
    broker.fail('produce', errorCodes.leaderNotAvailable)
    return send(producer)
  },
  'events-listener-removed': async (producer) => {
    const removes = ['producer.network.request', 'producer.network.request_queue_size'].map((name) => producer.on(name, noop))
    await send(producer)
    for (const remove of removes) remove()
  },
}

const adminUses: Record<string, (admin: any) => unknown> = {
  'list-topics': (admin) => admin.listTopics(),
  'fetch-topic-metadata': (admin) => admin.fetchTopicMetadata({ topics: ['topic'] }),
  'fetch-topic-offsets': (admin) => admin.fetchTopicOffsets('topic'),
  'create-delete-topic': async (admin) => {
    await admin.createTopics({ topics: [{ topic: 'temporary' }], waitForLeaders: true })
    await admin.deleteTopics({ topics: ['temporary'] })
  },
  'create-topic-fails': async (admin) => {
    broker.fail('createTopics', errorCodes.topicExists)
    await admin.createTopics({ topics: [{ topic: 'topic' }] })
  },
  'list-groups': (admin) => admin.listGroups(),
  'describe-groups': (admin) => admin.describeGroups(['group']),
  'describe-cluster': (admin) => admin.describeCluster(),
  'fetch-offsets': (admin) => admin.fetchOffsets({ groupId: 'group', topics: ['topic'] }),
}

const consumerUses: Record<string, (consumer: any) => unknown> = {
  'each-message': (consumer) => consume(consumer),
  'each-batch': (consumer) => consume(consumer, { eachBatch: true }),
  'each-batch-manual': (consumer) =>
    consume(
      consumer,
      { eachBatch: true, eachBatchAutoResolve: false },
      async ({ batch, resolveOffset, heartbeat, commitOffsetsIfNecessary }) => {
        for (const message of batch.messages) resolveOffset(message.offset)
        await heartbeat()
        await commitOffsetsIfNecessary()
      },
    ),
  concurrent: (consumer) => consume(consumer, { partitionsConsumedConcurrently: 3 }),
  'auto-commit-interval': (consumer) => consume(consumer, { autoCommitInterval: 1 }),
  'manual-commit': async (consumer) => {
    await consume(consumer, { autoCommit: false })
    await consumer.commitOffsets([{ topic: 'topic', partition: 0, offset: '1' }])
  },
  seek: async (consumer) => {
    await consume(consumer)
    consumer.seek({ topic: 'topic', partition: 0, offset: '0' })
  },
  'pause-resume': async (consumer) => {
    await consume(consumer)
    consumer.pause([{ topic: 'topic' }])
    consumer.resume([{ topic: 'topic' }])
  },
  'stop-run-again': async (consumer) => {
    await consume(consumer)
    await consumer.stop()
    await consumer.run({ eachMessage: async () => {} })
  },
  'handler-throws': (consumer) => {
    let failed = false
    return consume(consumer, {}, () => {
      if (failed) return
      failed = true
      throw new Error('expected')
    })
  },
  rebalance: async (consumer) => {
    await consume(consumer)
    const joined = eventOf(consumer, 'consumer.group_join')
    broker.fail('heartbeat', errorCodes.rebalanceInProgress)
    await joined
  },
  'unknown-member': async (consumer) => {
    await consume(consumer)
    const joined = eventOf(consumer, 'consumer.group_join')
    broker.fail('heartbeat', errorCodes.unknownMember)
    await joined
  },
  'fetch-error-retried': async (consumer) => {
    await consume(consumer)
    const fetched = eventOf(consumer, 'consumer.fetch')
    broker.fail('fetch', errorCodes.notLeader)
    await fetched
  },
  'commit-fails': async (consumer) => {
    await consume(consumer, { autoCommit: false })
    broker.fail('offsetCommit', errorCodes.coordinatorNotAvailable, 100)
    await expectError(() => consumer.commitOffsets([{ topic: 'topic', partition: 0, offset: '1' }]))
    broker.reset()
  },
  'connection-lost': async (consumer) => {
    await consume(consumer)
    broker.cut()
    await eventOf(consumer, 'consumer.fetch')
  },
  'crash-restarts': async (consumer) => {
    broker.fail('joinGroup', errorCodes.coordinatorNotAvailable, 5)
    const crashed = eventOf(consumer, 'consumer.crash')
    const fetched = eventOf(consumer, 'consumer.fetch')
    await consumer.connect()
    await consumer.subscribe({ topic: 'topic' })
    await consumer.run({ eachMessage: async () => {} })
    await crashed
    broker.reset()
    await fetched
  },
  'subscribe-pattern': async (consumer) => {
    await consumer.connect()
    await consumer.subscribe({ topics: [/top.*/] })
    const joined = eventOf(consumer, 'consumer.group_join')
    await consumer.run({ eachMessage: async () => {} })
    await joined
  },
  'describe-group': async (consumer) => {
    await consumer.connect()
    await consumer.describeGroup()
  },
}

const transaction = async (producer: any, end: (transaction: any) => unknown) => {
  const current = await producer.transaction()
  await send(current)
  await end(current)
}

const transactionUses: Record<string, (producer: any) => unknown> = {
  commit: (producer) => transaction(producer, (current) => current.commit()),
  abort: (producer) => transaction(producer, (current) => current.abort()),
  'send-offsets': (producer) =>
    transaction(producer, async (current) => {
      await current.sendOffsets({ consumerGroupId: 'group', topics: [{ topic: 'topic', partitions: [{ partition: 0, offset: '1' }] }] })
      await current.commit()
    }),
  'send-fails-abort': async (producer) => {
    const current = await producer.transaction()
    broker.fail('addPartitionsToTxn', errorCodes.topicExists)
    await expectError(() => send(current))
    await current.abort()
  },
}

export const scenarios: Record<string, Scenario> = {}

for (const [name, use] of Object.entries(producerUses)) {
  scenarios[`producer-${name}`] = scenario(() => withProducer({}, use))
  scenarios[`shared-producer-${name}`] = scenario(async () => {
    await use(sharedProducer)
  })
}
for (const [name, use] of Object.entries(adminUses)) {
  scenarios[`admin-${name}`] = scenario(() => withAdmin(use))
  scenarios[`shared-admin-${name}`] = scenario(async () => {
    await use(sharedAdmin)
  })
}
for (const [name, use] of Object.entries(consumerUses)) {
  scenarios[`consumer-${name}`] = scenario(async () => {
    const consumer = createConsumer()
    await use(consumer)
    await consumer.disconnect()
  })
}
/** disconnect() is called before run() resolved. The consumer connects again (tulios/kafkajs#1639). */
scenarios['consumer-disconnect-once-while-joining'] = scenario(async () => {
  const consumer = createConsumer({}, createKafka({ retry: { initialRetryTime: 50 } }))
  await consumer.connect()
  await consumer.subscribe({ topic: 'topic' })
  const joining = broker.hold('joinGroup')
  consumer.run({ eachMessage: async () => {} }).catch(noop)
  await joining
  await consumer.disconnect()
})
for (const [name, use] of Object.entries(transactionUses)) {
  scenarios[`transaction-${name}`] = scenario(() =>
    withProducer({ transactionalId: `transaction-${counter++}`, maxInFlightRequests: 1 }, use),
  )
}

const connectFails = (create: (kafka: any) => any, options: () => object) =>
  scenario(async () => {
    const client = create(createKafka(options()))
    await expectError(() => client.connect())
    await client.disconnect()
  })

const clients: Record<string, (kafka: any) => any> = {
  producer: (kafka) => kafka.producer(),
  consumer: (kafka) => createConsumer({}, kafka),
  admin: (kafka) => kafka.admin(),
}

for (const [name, create] of Object.entries(clients)) {
  scenarios[`${name}-connect-disconnect`] = scenario(async () => {
    const client = create(createKafka())
    await client.connect()
    await client.disconnect()
  })
  scenarios[`${name}-never-connected`] = scenario(async () => {
    create(shared)
  })
  scenarios[`${name}-disconnect-without-connect`] = scenario(async () => {
    await create(shared).disconnect()
  })
  scenarios[`${name}-connect-refused`] = connectFails(create, unreachable)
  scenarios[`${name}-connection-closed-by-broker`] = connectFails(create, () => {
    broker.setAccepting(false)
    return {}
  })
  scenarios[`${name}-one-broker-down`] = scenario(async () => {
    const client = create(createKafka({ brokers: [`127.0.0.1:${closedPort}`, `127.0.0.1:${broker.port}`] }))
    await client.connect()
    await client.disconnect()
  })
  scenarios[`${name}-brokers-function-throws`] = connectFails(create, () => ({
    brokers: () => Promise.reject(new Error('expected')),
  }))
  scenarios[`${name}-sasl`] = scenario(async () => {
    const client = create(createKafka({ sasl: { mechanism: 'plain', username: 'user', password: 'password' } }))
    await client.connect()
    await client.disconnect()
  })
  scenarios[`${name}-sasl-fails`] = connectFails(create, () => {
    broker.fail('saslAuthenticate', errorCodes.saslFailed, 100)
    return { sasl: { mechanism: 'plain', username: 'user', password: 'wrong' } }
  })
}

Object.assign(scenarios, {
  'producer-idempotent': scenario(() => withProducer({ idempotent: true, maxInFlightRequests: 1 }, send)),
  'producer-disconnect-with-request-in-flight': scenario(async () => {
    const producer = shared.producer()
    await producer.connect()
    const pending = ignoreError(() => send(producer))
    await producer.disconnect()
    await pending
  }),
  'producer-connection-lost': scenario(async () => {
    const producer = shared.producer()
    await producer.connect()
    await send(producer)
    broker.cut()
    await send(producer)
    await producer.disconnect()
  }),
  'producer-connection-lost-with-request-in-flight': scenario(async () => {
    const producer = shared.producer()
    await producer.connect()
    await send(producer)
    broker.setHanging(true)
    const pending = send(producer)
    broker.setHanging(false)
    broker.cut()
    await pending
    await producer.disconnect()
  }),
  'producer-request-timeout': scenario(async () => {
    const producer = createKafka({ requestTimeout: 5, retry: { ...retry, retries: 0 } }).producer()
    await producer.connect()
    await send(producer)
    broker.setHanging(true)
    await expectError(() => send(producer))
    broker.setHanging(false)
    await producer.disconnect()
  }),
  // The broker accepts the connection but never answers the TLS handshake.
  'producer-connection-timeout': scenario(async () => {
    const producer = createKafka({ ssl: true, connectionTimeout: 5, retry: { ...retry, retries: 1 } }).producer()
    await expectError(() => producer.connect())
    await producer.disconnect()
  }),
  'producer-api-versions-timeout': scenario(async () => {
    broker.setHanging(true)
    const producer = createKafka({ requestTimeout: 5, retry: { ...retry, retries: 1 } }).producer()
    await ignoreError(() => producer.connect())
    broker.setHanging(false)
    await producer.disconnect()
  }),
  'producer-logger': scenario(async () => {
    const kafka = createKafka({ logCreator: () => noop })
    kafka.logger().setLogLevel(kafkajs.logLevel.DEBUG)
    const producer = kafka.producer()
    await producer.connect()
    await send(producer)
    await producer.disconnect()
  }),
  'consumer-disconnect-twice-while-joining': scenario(async () => {
    const consumer = createConsumer()
    await consumer.connect()
    await consumer.subscribe({ topic: 'topic' })
    const running = consumer.run({ eachMessage: async () => {} })
    await consumer.disconnect()
    await ignoreError(() => running)
    await consumer.disconnect()
  }),
  'consumer-crash-without-restart': scenario(async () => {
    const consumer = createConsumer({ retry: { ...retry, restartOnFailure: async () => false } })
    broker.fail('joinGroup', errorCodes.coordinatorNotAvailable, 100)
    const crashed = eventOf(consumer, 'consumer.crash')
    await consumer.connect()
    await consumer.subscribe({ topic: 'topic' })
    await consumer.run({ eachMessage: async () => {} })
    await crashed
    broker.reset()
    await consumer.disconnect()
  }),
  'consumer-subscribe-unknown-topic': scenario(async () => {
    const consumer = createConsumer({}, createKafka({ retry: { initialRetryTime: 50 } }))
    await consumer.connect()
    broker.fail('metadata', errorCodes.unknownTopic, 100)
    await expectError(() => consumer.subscribe({ topic: 'unknown' }))
    broker.reset()
    await consumer.disconnect()
  }),
})
