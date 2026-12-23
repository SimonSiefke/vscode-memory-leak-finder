import { expectError, ignoreError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = 'x'.repeat(50_000)
let redisServer: any
let postgresServer: any
let sharedRedis: any
let sharedPostgres: any

// Replies to the commands that the scenarios send. RESP3 is only used for the handshake and for pushed messages.
const createRedisServer = () => {
  const store = new Map<string, string>()
  const bulk = (value: string | undefined) => (value === undefined ? '_\r\n' : `$${Buffer.byteLength(value)}\r\n${value}\r\n`)
  const reply = (socket: any, [command, ...args]: string[]) => {
    switch (command.toUpperCase()) {
      case 'HELLO':
        return args.includes('denied')
          ? '-WRONGPASS invalid username-password pair\r\n'
          : '%2\r\n$6\r\nserver\r\n$5\r\nredis\r\n$5\r\nproto\r\n:3\r\n'
      case 'GET':
        return bulk(store.get(args[0]))
      case 'SET':
        store.set(args[0], args[1])
        return '+OK\r\n'
      case 'DEL':
        return `:${args.filter((key) => store.delete(key)).length}\r\n`
      case 'HGETALL':
        return '%1\r\n$1\r\na\r\n$1\r\nb\r\n'
      case 'SMEMBERS':
        return '*2\r\n$1\r\na\r\n$1\r\nb\r\n'
      case 'INCR':
        return ':1\r\n'
      case 'SUBSCRIBE':
        socket.data.subscribed = args[0]
        return `>3\r\n$9\r\nsubscribe\r\n${bulk(args[0])}:1\r\n>3\r\n$7\r\nmessage\r\n${bulk(args[0])}$5\r\nhello\r\n`
      case 'UNSUBSCRIBE':
        return `>3\r\n$11\r\nunsubscribe\r\n${bulk(args[0] ?? socket.data.subscribed)}:0\r\n`
      case 'HANG':
        return ''
      case 'QUIT-NOW':
        socket.terminate()
        return ''
      default:
        return `-ERR unknown command ${command}\r\n`
    }
  }
  return Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      open(socket: any) {
        socket.data = { buffered: '' }
      },
      data(socket: any, data: Buffer) {
        socket.data.buffered += data.toString('latin1')
        while (true) {
          const { buffered } = socket.data
          const header = /^\*(\d+)\r\n/.exec(buffered)
          if (!header) return
          let offset = header[0].length
          const args: string[] = []
          for (let index = 0; index < Number(header[1]); index++) {
            const end = buffered.indexOf('\r\n', offset)
            if (end === -1) return
            const length = Number(buffered.slice(offset + 1, end))
            if (buffered.length < end + 2 + length + 2) return
            args.push(buffered.slice(end + 2, end + 2 + length))
            offset = end + 2 + length + 2
          }
          socket.data.buffered = buffered.slice(offset)
          socket.write(reply(socket, args))
        }
      },
      error: noop,
      drain: noop,
    },
  })
}

// Accepts every login. Answers extended queries with one row, and queries that contain "fail" with an error.
const createPostgresServer = () => {
  const packet = (type: string, ...parts: (Buffer | string)[]) => {
    const body = Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part) : part)))
    const head = Buffer.alloc(5)
    head.write(type)
    head.writeInt32BE(body.length + 4, 1)
    return Buffer.concat([head, body])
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
  const ready = packet('Z', 'I')
  const failure = packet('E', 'SERROR\0C42P01\0Mexpected failure\0\0')
  const description = packet('T', int16(1), 'value\0', int32(0), int16(0), int32(25), int16(-1), int32(-1), int16(0))
  const row = packet('D', int16(1), int32(5), 'hello')
  return Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      open(socket: any) {
        socket.data = { buffered: Buffer.alloc(0), started: false, failed: false, statements: new Map() }
      },
      data(socket: any, data: Buffer) {
        const state = socket.data
        state.buffered = Buffer.concat([state.buffered, data])
        const output: Buffer[] = []
        while (true) {
          const { buffered } = state
          if (!state.started) {
            if (buffered.length < 8 || buffered.length < buffered.readInt32BE(0)) break
            const length = buffered.readInt32BE(0)
            state.buffered = buffered.subarray(length)
            if (buffered.readInt32BE(4) === 80877103) {
              socket.write('N')
              continue
            }
            state.started = true
            output.push(packet('R', int32(0)), packet('S', 'client_encoding\0UTF8\0'), packet('K', int32(1), int32(2)), ready)
            continue
          }
          if (buffered.length < 5 || buffered.length < buffered.readInt32BE(1) + 1) break
          const type = String.fromCharCode(buffered[0])
          const body = buffered.subarray(5, buffered.readInt32BE(1) + 1).toString('latin1')
          state.buffered = buffered.subarray(buffered.readInt32BE(1) + 1)
          if (type === 'X') return void socket.end()
          if (type === 'S') {
            output.push(ready)
            state.failed = false
          }
          if (state.failed) continue
          if (type === 'P' && body.includes('hang')) return
          if (type === 'P' && body.includes('disconnect')) return void socket.terminate()
          if ((type === 'P' || type === 'Q') && body.includes('fail')) {
            output.push(failure)
            state.failed = type === 'P'
            if (type === 'Q') output.push(ready)
          } else if (type === 'P') {
            state.parameters = (body.match(/\$\d/g) ?? []).length
            output.push(packet('1'))
          } else if (type === 'D') {
            if (body[0] === 'S')
              output.push(packet('t', int16(state.parameters), ...Array.from({ length: state.parameters }, () => int32(25))))
            output.push(description)
          } else if (type === 'B') output.push(packet('2'))
          else if (type === 'E') output.push(row, packet('C', 'SELECT 1\0'))
          else if (type === 'C') output.push(packet('3'))
          else if (type === 'Q') output.push(description, row, packet('C', 'SELECT 1\0'), ready)
        }
        if (output.length) socket.write(Buffer.concat(output))
      },
      error: noop,
      drain: noop,
    },
  })
}

const createRedis = (options?: any): any =>
  new Bun.RedisClient(`redis://127.0.0.1:${redisServer.port}`, { autoReconnect: false, ...options })
const createPostgres = (options?: any): any =>
  new Bun.SQL({ url: `postgres://user:password@127.0.0.1:${postgresServer.port}/db`, max: 1, ...options })

export const load = async () => {
  redisServer = createRedisServer()
  postgresServer = createPostgresServer()
  sharedRedis = createRedis()
  await sharedRedis.connect()
  sharedPostgres = createPostgres()
  await sharedPostgres`SELECT 1`
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
const commands: Record<string, (client: any) => unknown> = {
  'set-get': async (client) => {
    await client.set('key', large)
    await client.get('key')
    await client.del('key')
  },
  'get-buffer': async (client) => {
    await client.set('buffer', large)
    await client.getBuffer('buffer')
  },
  'missing-key': (client) => client.get('missing'),
  hash: (client) => client.hgetall('hash'),
  members: (client) => client.smembers('set'),
  pipeline: (client) => Promise.all(Array.from({ length: 20 }, (_, index) => client.set(`key-${index}`, 'a'))),
  'send-raw': (client) => client.send('GET', ['key']),
  'error-reply': (client) => expectError(() => client.send('UNKNOWN', [])),
  'invalid-argument': (client) => expectError(() => client.set({}, Symbol())),
}
for (const [name, run] of Object.entries(commands)) {
  add(`redis-shared-${name}`, () => run(sharedRedis))
  add(`redis-create-${name}`, async () => {
    const client = createRedis()
    await run(client)
    client.close()
  })
}
add('redis-create-unused', () => void createRedis())
add('redis-create-unused-close', () => createRedis().close())
add('redis-connect-close', async () => {
  const client = createRedis()
  await client.connect()
  client.close()
})
add('redis-callbacks', async () => {
  const client = createRedis()
  const closed = Promise.withResolvers<void>()
  client.onconnect = () => client.connected
  client.onclose = () => {
    void client.connected
    closed.resolve()
  }
  await client.connect()
  client.close()
  await closed.promise
})
add('redis-subscribe', async () => {
  const client = createRedis()
  await client.connect()
  const received = Promise.withResolvers<void>()
  await client.subscribe('channel', () => received.resolve(client))
  await received.promise
  await client.unsubscribe('channel')
  client.close()
})
add('redis-subscribe-close', async () => {
  const client = createRedis()
  await client.connect()
  await client.subscribe('channel', () => client)
  client.close()
})
add('redis-duplicate', async () => {
  const client = await sharedRedis.duplicate()
  await client.connect()
  client.close()
})
add('redis-refused', async () => {
  const client = new Bun.RedisClient('redis://127.0.0.1:1', { autoReconnect: false, connectionTimeout: 1000 })
  await expectError(() => client.get('a'))
  client.close()
})
add('redis-login-denied', async () => {
  const client = new Bun.RedisClient(`redis://denied:denied@127.0.0.1:${redisServer.port}`, { autoReconnect: false })
  await ignoreError(() => client.connect())
  client.close()
})
add('redis-pending-command-closed', async () => {
  const client = createRedis()
  await client.connect()
  const pending = client.send('HANG', []).catch(noop)
  client.close()
  await pending
})
add('redis-server-disconnects', async () => {
  const client = createRedis()
  await client.connect()
  await ignoreError(() => client.send('QUIT-NOW', []))
  client.close()
})
add('redis-invalid-url', () => expectError(() => new Bun.RedisClient('invalid://')))

const queries: Record<string, (sql: any) => unknown> = {
  simple: (sql) => sql`SELECT 1`,
  parameters: (sql) => sql`SELECT ${large} AS value, ${1}`,
  values: (sql) => sql`SELECT 1`.values(),
  raw: (sql) => sql`SELECT 1`.raw(),
  'simple-protocol': (sql) => sql`SELECT 1`.simple(),
  unsafe: (sql) => sql.unsafe('SELECT 1'),
  'unique-text': (sql) => sql.unsafe(`SELECT '${crypto.randomUUID()}'`),
  'unique-parameters': (sql) => sql.unsafe(`SELECT $1 AS a_${crypto.randomUUID().replaceAll('-', '')}`, ['a']),
  failing: (sql) => expectError(() => sql`SELECT fail`),
  'failing-parameters': (sql) => expectError(() => sql`SELECT fail ${1}`),
  'not-awaited': (sql) => void sql`SELECT 1`,
  'cancel-before-start': (sql) => {
    const query = sql`SELECT 1`
    query.cancel()
    return ignoreError(() => query)
  },
  parallel: (sql) => Promise.all(Array.from({ length: 10 }, () => sql`SELECT 1`)),
  transaction: (sql) => sql.begin((transaction: any) => transaction`SELECT 1`),
  'transaction-rollback': (sql) =>
    expectError(() =>
      sql.begin(async (transaction: any) => {
        await transaction`SELECT 1`
        throw new Error('expected')
      }),
    ),
  savepoint: (sql) => sql.begin((transaction: any) => transaction.savepoint((point: any) => point`SELECT 1`)),
  reserve: async (sql) => {
    const reserved = await sql.reserve()
    await reserved`SELECT 1`
    reserved.release()
  },
  'invalid-parameter': (sql) => ignoreError(() => sql`SELECT ${Symbol() as any}`),
}
for (const [name, run] of Object.entries(queries)) {
  add(`postgres-shared-${name}`, () => run(sharedPostgres))
  add(`postgres-create-${name}`, async () => {
    const sql = createPostgres()
    await run(sql)
    await sql.close()
  })
}
add('postgres-create-unused', () => void createPostgres())
add('postgres-create-unused-close', () => createPostgres().close())
add('postgres-connect-close', async () => {
  const sql = createPostgres({ onconnect: noop, onclose: noop })
  await sql.connect()
  await sql.close()
})
add('postgres-refused', async () => {
  const sql = new Bun.SQL({ url: 'postgres://user@127.0.0.1:1/db', max: 1, connectionTimeout: 1 })
  await expectError(() => sql`SELECT 1`)
  await sql.close()
})
add('postgres-pending-closed', async () => {
  const sql = createPostgres()
  await sql.connect()
  const pending = sql`SELECT hang`.catch(noop)
  await Bun.sleep(2)
  await sql.close({ timeout: 0 })
  await pending
})
add('postgres-server-disconnects', async () => {
  const sql = createPostgres()
  await expectError(() => sql`SELECT disconnect`)
  await sql.close()
})
add('postgres-invalid-options', () => expectError(() => new Bun.SQL({ adapter: 'invalid' })))
