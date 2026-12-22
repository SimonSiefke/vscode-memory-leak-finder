import net from 'node:net'
import { listen, noop } from '../../../src/helpers.ts'

/** Protocol codes of the requests that the broker answers, with the only version that it supports. */
const api = {
  produce: [0, 0],
  fetch: [1, 0],
  listOffsets: [2, 0],
  metadata: [3, 1],
  offsetCommit: [8, 2],
  offsetFetch: [9, 1],
  findCoordinator: [10, 1],
  joinGroup: [11, 0],
  heartbeat: [12, 0],
  leaveGroup: [13, 0],
  syncGroup: [14, 0],
  describeGroups: [15, 0],
  listGroups: [16, 0],
  saslHandshake: [17, 1],
  apiVersions: [18, 0],
  createTopics: [19, 0],
  deleteTopics: [20, 0],
  initProducerId: [22, 0],
  addPartitionsToTxn: [24, 0],
  addOffsetsToTxn: [25, 0],
  endTxn: [26, 0],
  txnOffsetCommit: [28, 0],
  saslAuthenticate: [36, 0],
} as const

type ApiName = keyof typeof api

const names = new Map(Object.entries(api).map(([name, [key]]) => [key as number, name as ApiName]))

const createReader = (buffer: Buffer) => {
  let offset = 0
  const int16 = () => buffer.readInt16BE((offset += 2) - 2)
  const int32 = () => buffer.readInt32BE((offset += 4) - 4)
  const int64 = () => buffer.readBigInt64BE((offset += 8) - 8)
  const take = (length: number) => (length < 0 ? Buffer.alloc(0) : buffer.subarray(offset, (offset += length)))
  const bytes = () => take(int32())
  const string = () => take(int16()).toString()
  const array = <T>(read: () => T): T[] => Array.from({ length: Math.max(int32(), 0) }, read)
  return { int16, int32, int64, bytes, string, array }
}

const int16 = (value: number) => {
  const buffer = Buffer.alloc(2)
  buffer.writeInt16BE(value)
  return buffer
}
const int32 = (value: number) => {
  const buffer = Buffer.alloc(4)
  buffer.writeInt32BE(value)
  return buffer
}
const int64 = (value: number | bigint) => {
  const buffer = Buffer.alloc(8)
  buffer.writeBigInt64BE(BigInt(value))
  return buffer
}
const bytes = (value: Buffer) => Buffer.concat([int32(value.length), value])
const string = (value: string) => Buffer.concat([int16(Buffer.byteLength(value)), Buffer.from(value)])
const array = <T>(values: readonly T[], write: (value: T) => readonly Buffer[]) =>
  Buffer.concat([int32(values.length), ...values.flatMap(write)])

/** A single Kafka broker with one partition per topic. It remembers only the last message of each topic. */
export const createKafkaBroker = async () => {
  const sockets = new Set<net.Socket>()
  const topics = new Map<string, { offset: number; message: Buffer }>()
  const failures = new Map<ApiName, { code: number; count: number }>()
  const held = new Map<ApiName, () => void>()
  let port = 0
  let accepting = true
  let hanging = false
  let members = 0

  const node = () => [int32(1), string('127.0.0.1'), int32(port)]

  const handlers: Record<
    ApiName,
    (request: ReturnType<typeof createReader>, error: number) => readonly Buffer[] | Promise<readonly Buffer[]>
  > = {
    apiVersions: (_, error) => [int16(error), array(Object.values(api), ([key, version]) => [int16(key), int16(version), int16(version)])],
    metadata: (request, error) => {
      const requested = request.array(request.string)
      const partition = () => [int16(0), int32(0), int32(1), array([1], (id) => [int32(id)]), array([1], (id) => [int32(id)])]
      return [
        array([0], () => [...node(), string('')]),
        int32(1),
        array(requested.length > 0 ? requested : [...topics.keys()], (topic) => [
          int16(error),
          string(topic),
          Buffer.from([0]),
          array([0], partition),
        ]),
      ]
    },
    produce: (request, error) => {
      request.int16()
      request.int32()
      const produced = request.array(() => ({
        topic: request.string(),
        sets: request.array(() => [request.int32(), request.bytes()] as const),
      }))
      for (const { topic, sets } of produced) {
        for (const [, set] of error ? [] : sets) {
          const messages = createReader(set)
          let read = 0
          while (read < set.length) {
            messages.int64()
            const message = messages.bytes()
            read += 12 + message.length
            topics.set(topic, { offset: (topics.get(topic)?.offset ?? -1) + 1, message: Buffer.from(message) })
          }
        }
      }
      return [
        array(produced, ({ topic, sets }) => [string(topic), array(sets, ([partition]) => [int32(partition), int16(error), int64(0)])]),
      ]
    },
    fetch: async (request, error) => {
      request.int32()
      const maxWaitTime = request.int32()
      request.int32()
      const requested = request.array(() => ({
        topic: request.string(),
        partitions: request.array(() => {
          const partition = { id: request.int32(), offset: Number(request.int64()) }
          request.int32()
          return partition
        }),
      }))
      const read = (topic: string, offset: number) => {
        const last = topics.get(topic)
        return last && last.offset >= offset ? Buffer.concat([int64(last.offset), bytes(last.message)]) : Buffer.alloc(0)
      }
      if (!error && !requested.some(({ topic, partitions }) => partitions.some(({ offset }) => read(topic, offset).length > 0)))
        await new Promise((resolve) => setTimeout(resolve, maxWaitTime))
      return [
        array(requested, ({ topic, partitions }) => [
          string(topic),
          array(partitions, ({ id, offset }) => [
            int32(id),
            int16(error),
            int64((topics.get(topic)?.offset ?? -1) + 1),
            bytes(error ? Buffer.alloc(0) : read(topic, offset)),
          ]),
        ]),
      ]
    },
    listOffsets: (request, error) => {
      request.int32()
      const requested = request.array(() => ({
        topic: request.string(),
        partitions: request.array(() => {
          const partition = { id: request.int32(), timestamp: Number(request.int64()) }
          request.int32()
          return partition
        }),
      }))
      return [
        array(requested, ({ topic, partitions }) => {
          const last = topics.get(topic)?.offset ?? -1
          return [
            string(topic),
            array(partitions, ({ id, timestamp }) => [
              int32(id),
              int16(error),
              array([timestamp === -2 ? Math.max(last, 0) : last + 1], (offset) => [int64(offset)]),
            ]),
          ]
        }),
      ]
    },
    offsetCommit: (request, error) => {
      request.string()
      request.int32()
      request.string()
      request.int64()
      const committed = request.array(() => ({
        topic: request.string(),
        partitions: request.array(() => {
          const id = request.int32()
          request.int64()
          request.string()
          return id
        }),
      }))
      return [array(committed, ({ topic, partitions }) => [string(topic), array(partitions, (id) => [int32(id), int16(error)])])]
    },
    offsetFetch: (request, error) => {
      request.string()
      const requested = request.array(() => ({ topic: request.string(), partitions: request.array(request.int32) }))
      return [
        array(requested, ({ topic, partitions }) => [
          string(topic),
          array(partitions, (id) => [int32(id), int64(-1), string(''), int16(error)]),
        ]),
      ]
    },
    findCoordinator: (_, error) => [int32(0), int16(error), string(''), ...node()],
    joinGroup: (request, error) => {
      request.string()
      request.int32()
      const member = request.string() || `member-${members++}`
      request.string()
      const [protocol, metadata] = request.array(() => [request.string(), request.bytes()] as const)[0]
      return [int16(error), int32(1), string(protocol), string(member), string(member), array([0], () => [string(member), bytes(metadata)])]
    },
    syncGroup: (request, error) => {
      request.string()
      request.int32()
      request.string()
      const assignments = request.array(() => {
        request.string()
        return request.bytes()
      })
      return [int16(error), bytes(assignments[0] ?? Buffer.alloc(0))]
    },
    heartbeat: (_, error) => [int16(error)],
    leaveGroup: (_, error) => [int16(error)],
    describeGroups: (request, error) => [
      array(request.array(request.string), (group) => [
        int16(error),
        string(group),
        string('Empty'),
        string('consumer'),
        string(''),
        int32(0),
      ]),
    ],
    listGroups: (_, error) => [int16(error), array(['group'], (group) => [string(group), string('consumer')])],
    createTopics: (request, error) => {
      const created = request.array(() => {
        const topic = request.string()
        request.int32()
        request.int16()
        request.array(() => [request.int32(), request.array(request.int32)])
        request.array(() => [request.string(), request.string()])
        return topic
      })
      return [array(created, (topic) => [string(topic), int16(error)])]
    },
    deleteTopics: (request, error) => {
      const deleted = request.array(request.string)
      for (const topic of deleted) topics.delete(topic)
      return [array(deleted, (topic) => [string(topic), int16(error)])]
    },
    initProducerId: (_, error) => [int32(0), int16(error), int64(1), int16(0)],
    addPartitionsToTxn: (request, error) => {
      request.string()
      request.int64()
      request.int16()
      const added = request.array(() => ({ topic: request.string(), partitions: request.array(request.int32) }))
      return [int32(0), array(added, ({ topic, partitions }) => [string(topic), array(partitions, (id) => [int32(id), int16(error)])])]
    },
    addOffsetsToTxn: (_, error) => [int32(0), int16(error)],
    endTxn: (_, error) => [int32(0), int16(error)],
    txnOffsetCommit: (request, error) => {
      request.string()
      request.string()
      request.int64()
      request.int16()
      const committed = request.array(() => ({
        topic: request.string(),
        partitions: request.array(() => {
          const id = request.int32()
          request.int64()
          request.string()
          return id
        }),
      }))
      return [int32(0), array(committed, ({ topic, partitions }) => [string(topic), array(partitions, (id) => [int32(id), int16(error)])])]
    },
    saslHandshake: (_, error) => [int16(error), array(['PLAIN'], (name) => [string(name)])],
    saslAuthenticate: (_, error) => [int16(error), string(error ? 'authentication failed' : ''), bytes(Buffer.alloc(0))],
  }

  const answer = async (socket: net.Socket, buffer: Buffer) => {
    const request = createReader(buffer)
    const name = names.get(request.int16())!
    request.int16()
    const correlationId = request.int32()
    request.string()
    const onHeld = held.get(name)
    if (onHeld) {
      held.delete(name)
      onHeld()
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const failure = failures.get(name)
    if (failure && --failure.count <= 0) failures.delete(name)
    // Requests with acks 0 expect no response.
    const silent = name === 'produce' && buffer.readInt16BE(10 + buffer.readInt16BE(8)) === 0
    const response = Buffer.concat([int32(correlationId), ...(await handlers[name](request, failure?.code ?? 0))])
    if (!silent && !hanging && socket.writable) socket.write(bytes(response))
  }

  const server = net.createServer({ noDelay: true }, (socket) => {
    socket.on('error', noop)
    if (!accepting) {
      socket.destroy()
      return
    }
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    let received: Buffer = Buffer.alloc(0)
    socket.on('data', (data: Buffer) => {
      received = Buffer.concat([received, data])
      while (received.length >= 4 && received.length >= 4 + received.readInt32BE(0)) {
        const end = 4 + received.readInt32BE(0)
        void answer(socket, received.subarray(4, end))
        received = received.subarray(end)
      }
    })
  })
  port = await listen(server)

  return {
    port,
    topics,
    /** Answers the next requests of this kind with an error code. */
    fail(name: ApiName, code: number, count = 1) {
      failures.set(name, { code, count })
    },
    /** Answers the next request of this kind a bit later. Resolves when it was received. */
    hold(name: ApiName) {
      return new Promise<void>((resolve) => held.set(name, resolve))
    },
    reset() {
      failures.clear()
      accepting = true
      hanging = false
    },
    cut() {
      for (const socket of sockets) socket.destroy()
    },
    setAccepting(value: boolean) {
      accepting = value
    },
    /** Reads the requests but doesn't answer them while true. */
    setHanging(value: boolean) {
      hanging = value
    },
  }
}
