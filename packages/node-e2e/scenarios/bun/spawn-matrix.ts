import { writeFile } from 'node:fs/promises'
import { expectError, ignoreError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = 'x'.repeat(200_000)

export const load = async () => {
  await writeFile('spawn-input.txt', large)
  await writeFile('ipc-child.js', 'process.on("message", (m) => { process.send(m); process.disconnect() }); process.send("ready")')
  await writeFile('ipc-exit.js', 'process.send("ready", () => process.exit())')
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
const inputStream = () =>
  new ReadableStream<any>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(large))
      controller.close()
    },
  })

add('exit', () => Bun.spawn(['true']).exited)
add('exit-ignored-output', () => Bun.spawn(['echo', 'a'], { stdout: 'ignore' }).exited)
add('unread-output', () => Bun.spawn(['echo', 'a'], { stdout: 'pipe', stderr: 'pipe' }).exited)
add('unread-output-accessed', async () => {
  const child = Bun.spawn(['echo', 'a'])
  void child.stdout
  await child.exited
})
add('unread-output-lazy', () => Bun.spawn(['echo', 'a'], { lazy: true, stdout: 'pipe' }).exited)
for (const method of ['text', 'bytes', 'json', 'blob']) {
  add(`read-${method}`, async () => {
    const child = Bun.spawn(['echo', '1'])
    await child.stdout[method]()
    await child.exited
  })
}
add('read-iterate', async () => {
  const child = Bun.spawn(['cat', 'spawn-input.txt'])
  for await (const _ of child.stdout);
  await child.exited
})
add('read-canceled', async () => {
  const child = Bun.spawn(['cat', 'spawn-input.txt'])
  const reader = child.stdout.getReader()
  await reader.read()
  await reader.cancel()
  await child.exited
})
add('read-canceled-while-running', async () => {
  const child = Bun.spawn(['sleep', '100'])
  await child.stdout.cancel()
  child.kill()
  await child.exited
})
add('read-pending-killed', async () => {
  const child = Bun.spawn(['sleep', '100'])
  const pending = child.stdout.text()
  child.kill()
  await pending
  await child.exited
})
add('read-response', async () => {
  const child = Bun.spawn(['cat', 'spawn-input.txt'])
  await new Response(child.stdout).text()
  await child.exited
})
const inputs: Record<string, () => any> = {
  bytes: () => new TextEncoder().encode(large),
  blob: () => new Blob([large]),
  file: () => Bun.file('spawn-input.txt'),
  response: () => new Response(large),
  request: () => new Request('http://localhost', { method: 'POST', body: large }),
  stream: inputStream,
}
for (const [name, create] of Object.entries(inputs)) {
  // A stream that can't be written completely causes an unhandled EPIPE rejection.
  const createUnread = name === 'stream' ? () => new Blob(['a']).stream() : create
  add(`stdin-${name}`, async () => {
    const child = Bun.spawn(['cat'], { stdin: create() })
    await child.stdout.text()
    await child.exited
  })
  add(`stdin-${name}-not-read`, async () => {
    // The pipe can be closed before everything is written.
    await ignoreError(() => Bun.spawn(['true'], { stdin: createUnread(), stdout: 'ignore' }).exited)
  })
  add(`stdin-${name}-missing-command`, () => expectError(() => Bun.spawn(['missing-command'], { stdin: create() })))
}
add('stdin-stream-never-ends', async () => {
  const child = Bun.spawn(['true'], { stdin: new ReadableStream<any>({ pull: noop }), stdout: 'ignore' })
  await child.exited
})
add('stdin-stream-error', async () => {
  const stdin = new ReadableStream<any>({
    start(controller) {
      controller.enqueue(new Uint8Array(1))
      setTimeout(() => controller.error(new Error('expected')), 1)
    },
  })
  const child = Bun.spawn(['cat'], { stdin, stdout: 'ignore' })
  await child.exited
})
add('stdin-pipe', async () => {
  const child = Bun.spawn(['cat'], { stdin: 'pipe' })
  child.stdin.write(large)
  await child.stdin.flush()
  await child.stdin.end()
  await child.stdout.text()
  await child.exited
})
add('stdin-pipe-unused', async () => {
  const child = Bun.spawn(['true'], { stdin: 'pipe' })
  await child.exited
})
add('stdin-pipe-not-ended-killed', async () => {
  const child = Bun.spawn(['cat'], { stdin: 'pipe', stdout: 'ignore' })
  child.stdin.write('a')
  child.kill()
  await child.exited
})
add('stdin-pipe-write-after-exit', async () => {
  const child = Bun.spawn(['true'], { stdin: 'pipe', stdout: 'ignore' })
  await child.exited
  try {
    child.stdin.write(large)
    await child.stdin.end()
  } catch {}
})
add('output-to-file', () => Bun.spawn(['echo', 'a'], { stdout: Bun.file('spawn-output.txt') }).exited)
add('output-to-buffer', () => Bun.spawn(['cat'], { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' }).stdout.text())
add('extra-pipe', async () => {
  const child = Bun.spawn(['true'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] })
  await child.exited
  const { closeSync } = await import('node:fs')
  if (typeof child.stdio[3] === 'number') closeSync(child.stdio[3])
})
add('on-exit', async () => {
  const { promise, resolve } = Promise.withResolvers<void>()
  const child = Bun.spawn(['true'], { onExit: () => resolve(child.pid) })
  await promise
})
add('kill', async () => {
  const child = Bun.spawn(['sleep', '100'])
  child.kill('SIGKILL')
  await child.exited
})
add('timeout-fires', () => Bun.spawn(['sleep', '100'], { timeout: 5 }).exited)
add('timeout-unused', () => Bun.spawn(['true'], { timeout: 300_000 }).exited)
add('max-buffer', () => Bun.spawn(['yes'], { maxBuffer: 1000 }).exited)
add('signal-aborted', async () => {
  const controller = new AbortController()
  const child = Bun.spawn(['sleep', '100'], { signal: controller.signal })
  controller.abort()
  await child.exited
})
add('signal-already-aborted', async () => {
  try {
    await Bun.spawn(['sleep', '100'], { signal: AbortSignal.abort() }).exited
  } catch {}
})
add('resource-usage', async () => {
  const child = Bun.spawn(['true'])
  await child.exited
  child.resourceUsage()
})
add('ref-unref', async () => {
  const child = Bun.spawn(['true'])
  child.unref()
  child.ref()
  await child.exited
})
add('dispose', async () => {
  await using child = Bun.spawn(['sleep', '100'])
  void child
})
add('exited-accessed-late', async () => {
  const { promise, resolve } = Promise.withResolvers<void>()
  const child = Bun.spawn(['true'], { onExit: () => resolve() })
  await promise
  await child.exited
})
add('missing-command', () => expectError(() => Bun.spawn(['missing-command'])))
add('missing-folder', () => expectError(() => Bun.spawn(['true'], { cwd: '/missing' })))
add('missing-command-with-ipc', () => expectError(() => Bun.spawn(['missing-command'], { ipc: noop })))
add('missing-command-with-signal', () =>
  expectError(() => Bun.spawn(['missing-command'], { signal: new AbortController().signal, timeout: 300_000 })),
)
add('invalid-options', async () => {
  await expectError(() => Bun.spawn([]))
  await expectError(() => Bun.spawn(['true'], { stdin: 'invalid' }))
})
for (const serialization of ['advanced', 'json']) {
  add(`ipc-${serialization}`, async () => {
    const child = Bun.spawn([process.execPath, 'ipc-child.js'], {
      serialization,
      ipc(message: any, subprocess: any) {
        if (message === 'ready') subprocess.send({ large })
      },
    })
    await child.exited
  })
  add(`ipc-${serialization}-disconnect`, async () => {
    const child = Bun.spawn([process.execPath, 'ipc-child.js'], {
      serialization,
      ipc: (_: any, subprocess: any) => subprocess.disconnect(),
      onDisconnect: noop,
    })
    await child.exited
  })
  add(`ipc-${serialization}-killed`, async () => {
    const child = Bun.spawn(['sleep', '100'], { serialization, ipc: noop })
    child.send({ large })
    child.kill()
    await child.exited
  })
}
add('ipc-child-exits', () => Bun.spawn([process.execPath, 'ipc-exit.js'], { ipc: noop }).exited)

add('sync', () => Bun.spawnSync(['echo', 'a']))
add('sync-large', () => Bun.spawnSync(['cat', 'spawn-input.txt']))
add('sync-input', () => Bun.spawnSync(['cat'], { stdin: new TextEncoder().encode(large) }))
add('sync-timeout', () => Bun.spawnSync(['sleep', '100'], { timeout: 5 }))
add('sync-max-buffer', () => Bun.spawnSync(['yes'], { maxBuffer: 1000 }))
add('sync-missing-command', () => expectError(() => Bun.spawnSync(['missing-command'])))

add('terminal', async () => {
  const child = Bun.spawn(['echo', 'a'], { terminal: { cols: 80, rows: 24, data: noop, exit: noop } })
  await child.exited
  child.terminal.close()
})
add('terminal-killed', async () => {
  const child = Bun.spawn(['cat'], { terminal: { data: noop } })
  child.terminal.write('hello\n')
  child.terminal.resize(100, 30)
  child.kill()
  await child.exited
  child.terminal.close()
})
add('terminal-missing-command', () => expectError(() => Bun.spawn(['missing-command'], { terminal: { data: noop } })))
add('terminal-unused', () => new Bun.Terminal({ data: noop }).close())
add('terminal-shared', async () => {
  await using terminal = new Bun.Terminal({ data: noop, exit: noop, drain: noop })
  await Bun.spawn(['echo', 'a'], { terminal }).exited
  await Bun.spawn(['echo', 'b'], { terminal }).exited
})
add('terminal-modes', () => {
  const terminal = new Bun.Terminal({ data: () => terminal })
  terminal.setRawMode(true)
  terminal.unref()
  terminal.ref()
  terminal.close()
})
