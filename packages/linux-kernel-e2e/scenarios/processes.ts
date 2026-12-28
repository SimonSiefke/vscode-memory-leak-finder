import assert from 'node:assert/strict'
import { execFile, spawn, type SpawnOptions } from 'node:child_process'
import { once } from 'node:events'
import { open, readFile, unlink } from 'node:fs/promises'
import { text } from 'node:stream/consumers'
import { promisify } from 'node:util'
import { Worker } from 'node:worker_threads'

const execute = promisify(execFile)

const run = async (command: string, args: string[], options: SpawnOptions = {}, input?: string) => {
  const child = spawn(command, args, { stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], ...options })
  if (input !== undefined) child.stdin?.end(input)
  const [[code, signal], stdout, stderr] = await Promise.all([
    once(child, 'close'),
    child.stdout && text(child.stdout),
    child.stderr && text(child.stderr),
  ])
  assert.equal(signal, null)
  assert.equal(code, 0, stderr ?? 'Child process failed')
  return { stdout, stderr }
}

export const processes = {
  exit: async () => {
    await run('/bin/true', [], { stdio: 'ignore' })
  },
  stdout: async () => {
    assert.equal((await execute('/bin/cat', ['input'])).stdout, 'one\ntwo\n')
  },
  stderr: async () => {
    assert.equal((await run('/bin/sh', ['-c', 'echo done >&2'])).stderr, 'done\n')
  },
  'pipe-roundtrip': async () => {
    const input = 'ab'.repeat(65536)
    assert.equal((await run('/bin/cat', [], {}, input)).stdout, input)
  },
  'pipe-chain': async () => {
    const producer = spawn('/bin/cat', ['input'])
    const consumer = spawn('/bin/wc', ['-l'])
    producer.stdout.pipe(consumer.stdin)
    const [[first], [second], output] = await Promise.all([once(producer, 'close'), once(consumer, 'close'), text(consumer.stdout)])
    assert.equal(first, 0)
    assert.equal(second, 0)
    assert.equal(output.trim(), '2')
  },
  'file-stdin': async () => {
    await using file = await open('input')
    assert.equal((await run('/bin/cat', [], { stdio: [file.fd, 'pipe', 'pipe'] })).stdout, 'one\ntwo\n')
  },
  'file-stdout': async () => {
    await using file = await open('output', 'w')
    await run('/bin/cat', ['input'], { stdio: ['ignore', file.fd, 'pipe'] })
    assert.equal(await readFile('output', 'utf8'), 'one\ntwo\n')
    await unlink('output')
  },
  'working-directory': async () => {
    assert.equal((await run('/bin/cat', ['item'], { cwd: 'tree/sub' })).stdout, 'nested')
  },
  'worker-message': async () => {
    const worker = new Worker('require("node:worker_threads").parentPort.postMessage("ready")', { eval: true })
    const [[message], [code]] = await Promise.all([once(worker, 'message'), once(worker, 'exit')])
    assert.equal(message, 'ready')
    assert.equal(code, 0)
  },
  'worker-transfer': async () => {
    const buffer = new ArrayBuffer(4096)
    const worker = new Worker(
      'const {parentPort,workerData}=require("node:worker_threads"); parentPort.postMessage(workerData,[workerData])',
      { eval: true, workerData: buffer, transferList: [buffer] },
    )
    const [[message], [code]] = await Promise.all([once(worker, 'message'), once(worker, 'exit')])
    assert.equal(message.byteLength, 4096)
    assert.equal(buffer.byteLength, 0)
    assert.equal(code, 0)
  },
}
