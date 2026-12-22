import { execFile, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { cert, key } from '../../../src/certificate.ts'
import { listen, noop } from '../../../src/helpers.ts'

type ImportPackage = (name: string) => Promise<any>

export const redisPackages = { 'redis-memory-server': '0.18.1' }
export const mongodbPackages = { 'mongodb-memory-server-core': '12.1.0' }
export const postgresPackages = { 'embedded-postgres': '18.7.0-beta.19' }

const redisVersion = '8.12.2'
const mongodbVersion = '8.2.6'

export const getFreePort = async (): Promise<number> => {
  const server = net.createServer()
  const port = await listen(server)
  await new Promise((resolve) => server.close(resolve))
  return port
}

const canConnect = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1')
    socket.once('error', () => resolve(false))
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
  })

// The runner kills the measured process. The server then stops because the standard input of this wrapper ends.
const wrapper = `
const [command, ...args] = process.argv.slice(1)
const child = require('node:child_process').spawn(command, args, { stdio: ['ignore', 'ignore', 'inherit'] })
process.stdin.resume().once('end', () => child.kill('SIGKILL'))
child.once('exit', (code) => process.exit(code ?? 0))
`

const startServer = async (command: string, args: readonly string[], port: number): Promise<number> => {
  const child = spawn(process.execPath, ['-e', wrapper, '--', command, ...args], { stdio: ['pipe', 'ignore', 'pipe'] })
  let logs = ''
  child.stderr.on('data', (chunk) => (logs = (logs + chunk).slice(-2000)))
  let exited = false
  child.once('exit', () => (exited = true))
  while (!(await canConnect(port))) {
    if (exited) throw new Error(`${command} exited\n${logs}`)
    await delay(20)
  }
  return port
}

let folders = 0
const createFolder = (): string => {
  const folder = resolve(`database-${process.pid}-${folders++}`)
  mkdirSync(folder, { mode: 0o700 })
  return folder
}

// Compiled from source on first use, which takes a few minutes. Run once with a high --timeout.
const getRedisBinary = async (): Promise<string> => {
  process.env.npm_config_strict_ssl = 'true'
  const { default: module } = await import(
    pathToFileURL(join(process.argv[3], 'node_modules/redis-memory-server/lib/util/RedisBinary.js')).href
  )
  return module.default.getPath({ version: redisVersion, downloadDir: join(homedir(), '.cache/redis-binaries') })
}

export const startRedis = async (...args: readonly string[]): Promise<number> => {
  const binary = await getRedisBinary()
  const port = await getFreePort()
  const common = ['--port', `${port}`, '--bind', '127.0.0.1', '--dir', createFolder(), '--save', '', '--appendonly', 'no']
  return startServer(binary, [...common, ...args], port)
}

export const startRedisSentinel = async (masterPort: number): Promise<number> => {
  const binary = await getRedisBinary()
  const port = await getFreePort()
  const folder = createFolder()
  const config = join(folder, 'sentinel.conf')
  writeFileSync(config, `port ${port}\nbind 127.0.0.1\ndir ${folder}\nsentinel monitor main 127.0.0.1 ${masterPort} 1\n`)
  return startServer(binary, [config, '--sentinel'], port)
}

export const startMongodb = async (importPackage: ImportPackage): Promise<number> => {
  const { MongoBinary } = await importPackage('mongodb-memory-server-core')
  const downloadDir = join(homedir(), '.cache/mongodb-binaries')
  const binary = await MongoBinary.getPath({ version: mongodbVersion, downloadDir })
  const port = await getFreePort()
  const args = ['--port', `${port}`, '--bind_ip', '127.0.0.1', '--dbpath', createFolder(), '--replSet', 'main']
  return startServer(binary, [...args, '--wiredTigerCacheSizeGB', '0.25', '--setParameter', 'enableTestCommands=1'], port)
}

export const postgresOptions = { host: '127.0.0.1', user: 'postgres', database: 'postgres' }

/** The server accepts connections before it is ready, but answers with an error then. */
const isPostgresReady = (port: number) =>
  new Promise<boolean>((resolve) => {
    const parameters = Buffer.from('\0\x03\0\0user\0postgres\0database\0postgres\0\0')
    const length = Buffer.alloc(4)
    length.writeInt32BE(parameters.length + 4)
    const socket = net.connect(port, '127.0.0.1', () => socket.write(Buffer.concat([length, parameters])))
    socket.once('error', () => resolve(false))
    socket.once('data', (data) => {
      socket.destroy()
      resolve(data.toString('latin1', 0, 1) === 'R')
    })
  })

export const startPostgres = async (importPackage: ImportPackage): Promise<number> => {
  const platform = process.platform === 'win32' ? 'windows' : process.platform
  const name = `@embedded-postgres/${platform}-${process.arch}`
  const { initdb, postgres } = await importPackage(name)
  // Install scripts don't run, so the symlinks of the shared libraries are still missing.
  const script = join(process.argv[3], 'node_modules', name, 'scripts/hydrate-symlinks.js')
  await promisify(execFile)(process.execPath, [script])
  const folder = createFolder()
  await promisify(execFile)(initdb, ['-D', folder, '-U', 'postgres', '-A', 'trust', '--no-sync', '--no-locale', '-E', 'UTF8'])
  writeFileSync(join(folder, 'server.crt'), cert)
  writeFileSync(join(folder, 'server.key'), key, { mode: 0o600 })
  const port = await getFreePort()
  const settings = [
    'ssl=on',
    'fsync=off',
    'listen_addresses=127.0.0.1',
    'unix_socket_directories=',
    'max_connections=200',
    'shared_buffers=16MB',
  ]
  await startServer(postgres, ['-D', folder, '-p', `${port}`, ...settings.flatMap((setting) => ['-c', setting])], port)
  while (!(await isPostgresReady(port))) await new Promise((resolve) => setTimeout(resolve, 20))
  return port
}

/** Forwards connections to a server, so that a scenario can cut them. */
export const createProxy = async (targetPort: number) => {
  const sockets = new Set<net.Socket>()
  const add = (socket: net.Socket, other: net.Socket) => {
    sockets.add(socket)
    socket.on('error', noop)
    socket.once('close', () => {
      sockets.delete(socket)
      other.destroy()
    })
  }
  let accepting = true
  let forwarding = true
  const server = net.createServer({ noDelay: true }, (socket) => {
    if (!accepting) {
      socket.on('error', noop).destroy()
      return
    }
    const upstream = net.connect({ port: targetPort, host: '127.0.0.1', noDelay: true })
    add(socket, upstream)
    add(upstream, socket)
    socket.on('data', (data) => forwarding && upstream.write(data))
    upstream.on('data', (data) => forwarding && socket.write(data))
  })
  const port = await listen(server)
  return {
    port,
    cut() {
      for (const socket of sockets) socket.destroy()
    },
    setAccepting(value: boolean) {
      accepting = value
    },
    /** Drops all data while false, as if the server hangs. */
    setForwarding(value: boolean) {
      forwarding = value
    },
  }
}

const sendRedisCommand = (port: number, command: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => socket.write(`${command}\r\n`))
    socket.once('error', reject)
    socket.once('data', (data) => {
      socket.destroy()
      resolve(data.toString())
    })
  })

/** Two masters without replicas. */
export const startRedisCluster = async (): Promise<readonly [number, number]> => {
  // The bus port is only reachable from this machine because of --bind 127.0.0.1, so it needs no TLS.
  const options = ['--cluster-enabled', 'yes', '--cluster-announce-ip', '127.0.0.1', '--cluster-bus-port-protected-mode', 'no']
  const start = async (slots: string) => {
    // The cluster bus uses the port + 10000 by default, which can exceed the valid range.
    const port = await startRedis(...options, '--cluster-port', `${await getFreePort()}`)
    await sendRedisCommand(port, `CLUSTER ADDSLOTSRANGE ${slots}`)
    return port
  }
  const ports = [await start('0 8191'), await start('8192 16383')] as const
  const nodes = await sendRedisCommand(ports[0], 'CLUSTER NODES')
  const busPort = /@(\d+)/.exec(nodes)![1]
  await sendRedisCommand(ports[1], `CLUSTER MEET 127.0.0.1 ${ports[0]} ${busPort}`)
  for (const port of ports) {
    while (!(await sendRedisCommand(port, 'CLUSTER INFO')).includes('cluster_state:ok')) await delay(50)
    while (!(await sendRedisCommand(port, 'CLUSTER INFO')).includes('cluster_known_nodes:2')) await delay(50)
  }
  return ports
}

export const mysqlPackages = { 'mysql-memory-server': '1.18.0' }

const mysqlScript = `
const { createDB } = require(process.argv[1])
const stopped = new Promise((resolve) => process.stdin.resume().once('end', resolve))
createDB({ version: '8.4.x', xEnabled: 'OFF', logLevel: 'ERROR' }).then(async (database) => {
  console.log(database.port)
  await stopped
  await database.stop()
  process.exit()
})
`

/** The first call downloads about 60 MB. */
export const startMysql = async (): Promise<number> => {
  const TMPDIR = join(homedir(), '.cache/mysql-binaries')
  mkdirSync(TMPDIR, { recursive: true })
  const path = join(process.argv[3], 'node_modules/mysql-memory-server')
  const child = spawn(process.execPath, ['-e', mysqlScript, '--', path], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, TMPDIR },
  })
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', () => reject(new Error('MySQL did not start')))
    child.stdout.on('data', (data) => {
      const port = Number(/^(\d+)$/m.exec(data.toString())?.[1])
      if (port) resolve(port)
    })
  })
}
