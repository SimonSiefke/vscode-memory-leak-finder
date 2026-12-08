import { execFile } from 'node:child_process'
import { appendFile, mkdir, readdir, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

/**
 * Per-command IPC codec instrumentation for VS Code dev builds.
 *
 * Snippets are appended to the compiled `ipc.js` and `rpcProtocol.js` modules.
 * Running inside the module, they can rebind `serialize`/`deserialize` and wrap
 * prototype/static methods without matching method bodies. Every process that
 * loads those modules accumulates into `globalThis.__vscodeIpcCodecStats`:
 *
 *   { channel: { "<channel>.<command>": Entry }, rpc: { "<Proxy>.<method>": Entry } }
 *
 * Timings use performance.now() and include the codec only: for channel IPC,
 * encode = `send` minus `sendBuffer`, decode = the header and body
 * `deserialize` calls; for RPC, the MessageIO (de)serialize methods.
 *
 * The original checkout is not modified: `createInstrumentedOverlay` builds a
 * sibling app directory with symlinks to everything except `out/`, which is
 * hard-linked (or copied) with the two patched files written fresh.
 */

export interface StatsEntry {
  outCount: number
  outBytes: number
  encodeMs: number
  sendMs: number
  inCount: number
  inBytes: number
  decodeMs: number
}

export interface ProcessStats {
  readonly channel: Record<string, StatsEntry>
  readonly rpc: Record<string, StatsEntry>
}

const prelude = `
const __ipcStats = (globalThis.__vscodeIpcCodecStats ??= { channel: {}, rpc: {}, errors: [] });
const __ipcNow = () => performance.now();
const __ipcEntry = (kind, key) => (__ipcStats[kind][key] ??= { outCount: 0, outBytes: 0, encodeMs: 0, sendMs: 0, inCount: 0, inBytes: 0, decodeMs: 0 });
`

export const channelSnippet = `
;(() => {
${prelude}
try {
  const idMaps = new WeakMap();
  const getIds = (self) => {
    let map = idMaps.get(self);
    if (!map) {
      map = new Map();
      idMaps.set(self, map);
    }
    return map;
  };
  // header: [type, id, channelName, name] for requests, [type, id] otherwise.
  const keyForHeader = (self, header) => {
    const type = header[0];
    if (type === 100 || type === 102) {
      const key = header[2] + '.' + header[3];
      getIds(self).set(header[1], key);
      return key;
    }
    if (type === 200) {
      return '(initialize)';
    }
    const key = getIds(self).get(header[1]);
    if (type === 101 || type === 103) {
      return (key ?? '(unknown)') + ' (dispose)';
    }
    return key ?? '(unknown)';
  };

  for (const Cls of [ChannelServer, ChannelClient]) {
    const originalSend = Cls.prototype.send;
    const originalSendBuffer = Cls.prototype.sendBuffer;
    let transportMs = 0;
    let lastBytes = 0;
    Cls.prototype.sendBuffer = function (message) {
      const start = __ipcNow();
      lastBytes = message.byteLength;
      try {
        return originalSendBuffer.call(this, message);
      } finally {
        transportMs += __ipcNow() - start;
      }
    };
    Cls.prototype.send = function (header, body) {
      const key = keyForHeader(this, header);
      const start = __ipcNow();
      const transportBefore = transportMs;
      lastBytes = 0;
      try {
        return originalSend.call(this, header, body);
      } finally {
        const total = __ipcNow() - start;
        const transport = transportMs - transportBefore;
        const entry = __ipcEntry('channel', key);
        entry.outCount++;
        entry.outBytes += lastBytes;
        entry.encodeMs += total - transport;
        entry.sendMs += transport;
      }
    };
  }

  let depth = 0;
  let decodeTarget = null;
  const originalDeserialize = deserialize;
  deserialize = function (reader) {
    const target = decodeTarget;
    if (depth > 0 || !target || target.calls >= 2) {
      depth++;
      try {
        return originalDeserialize(reader);
      } finally {
        depth--;
      }
    }
    depth++;
    const start = __ipcNow();
    let result;
    try {
      result = originalDeserialize(reader);
      return result;
    } finally {
      depth--;
      target.ms += __ipcNow() - start;
      if (target.calls++ === 0 && Array.isArray(result)) {
        // IPCClient attaches a ChannelClient and a ChannelServer to the same
        // protocol; each fully decodes every message and drops the other's.
        const isRequest = result[0] < 200;
        target.key = isRequest === target.handlesRequests ? keyForHeader(target.self, result) : '(discarded by ' + target.role + ')';
      }
    }
  };
  for (const [Cls, name, role, handlesRequests] of [[ChannelServer, 'onRawMessage', 'ChannelServer', true], [ChannelClient, 'onBuffer', 'ChannelClient', false]]) {
    const original = Cls.prototype[name];
    Cls.prototype[name] = function (message) {
      const previous = decodeTarget;
      const target = (decodeTarget = { self: this, ms: 0, calls: 0, key: '(unknown)', role, handlesRequests });
      try {
        return original.call(this, message);
      } finally {
        decodeTarget = previous;
        const entry = __ipcEntry('channel', target.key);
        entry.inCount++;
        entry.inBytes += message.byteLength;
        entry.decodeMs += target.ms;
      }
    };
  }
} catch (error) {
  __ipcStats.errors.push('channel: ' + String(error));
}
})();
`

export const rpcSnippet = `
;(() => {
${prelude}
try {
  // Request ids are per protocol instance; keyed globally here. With several
  // extension hosts in one process a few replies can be misattributed.
  const outgoing = new Map();
  const incoming = new Map();
  const nameOf = (rpcId, method) => getStringIdentifierForProxy(rpcId) + '.' + method;
  let pendingArgsMs = 0;
  let incomingTarget = null;

  const timed = (name, after) => {
    const original = MessageIO[name];
    MessageIO[name] = function (...args) {
      const start = __ipcNow();
      const result = original.apply(this, args);
      after(__ipcNow() - start, args, result);
      return result;
    };
  };

  timed('serializeRequestArguments', (ms) => {
    pendingArgsMs += ms;
  });
  timed('serializeRequest', (ms, [req, rpcId, method], result) => {
    const key = nameOf(rpcId, method);
    outgoing.set(req, key);
    const entry = __ipcEntry('rpc', key);
    entry.outCount++;
    entry.outBytes += result.byteLength;
    entry.encodeMs += ms + pendingArgsMs;
    pendingArgsMs = 0;
  });
  for (const name of ['serializeReplyOK', 'serializeReplyErr']) {
    timed(name, (ms, [req], result) => {
      const key = (incoming.get(req) ?? '(unknown)') + ' (reply)';
      incoming.delete(req);
      const entry = __ipcEntry('rpc', key);
      entry.outCount++;
      entry.outBytes += result.byteLength;
      entry.encodeMs += ms;
    });
  }
  for (const name of ['deserializeRequestJSONArgs', 'deserializeRequestMixedArgs']) {
    timed(name, (ms, _args, result) => {
      if (incomingTarget) {
        incomingTarget.key = nameOf(result.rpcId, result.method);
        incoming.set(incomingTarget.req, incomingTarget.key);
        incomingTarget.ms += ms;
      }
    });
  }
  for (const name of ['deserializeReplyOKJSON', 'deserializeReplyOKJSONWithBuffers', 'deserializeReplyOKVSBuffer', 'deserializeReplyErrError']) {
    timed(name, (ms) => {
      if (incomingTarget) {
        incomingTarget.ms += ms;
      }
    });
  }

  const originalReceive = RPCProtocol.prototype._receiveOneMessage;
  RPCProtocol.prototype._receiveOneMessage = function (rawmsg) {
    const type = rawmsg.byteLength > 0 ? rawmsg.readUInt8(0) : 0;
    const req = rawmsg.byteLength >= 5 ? rawmsg.readUInt32BE(1) : 0;
    // 1-4 requests, 5 ack, 6 cancel, >= 7 replies
    const initialKey = type === 5 ? '(ack)' : type === 6 ? '(cancel)' : type >= 7 ? (outgoing.get(req) ?? '(unknown)') + ' (reply)' : '(unknown)';
    if (type >= 7) {
      outgoing.delete(req);
    }
    const previous = incomingTarget;
    const target = (incomingTarget = { req, ms: 0, key: initialKey });
    try {
      return originalReceive.call(this, rawmsg);
    } finally {
      incomingTarget = previous;
      const entry = __ipcEntry('rpc', target.key);
      entry.inCount++;
      entry.inBytes += rawmsg.byteLength;
      entry.decodeMs += target.ms;
    }
  };
} catch (error) {
  __ipcStats.errors.push('rpc: ' + String(error));
}
})();
`

export const instrumentedFiles: Readonly<Record<string, string>> = {
  'out/vs/base/parts/ipc/common/ipc.js': channelSnippet,
  'out/vs/workbench/services/extensions/common/rpcProtocol.js': rpcSnippet,
}

const execFileAsync = promisify(execFile)

const copyTree = async (from: string, to: string): Promise<void> => {
  try {
    await execFileAsync('cp', ['-al', from, to])
  } catch {
    // different filesystem: fall back to a real copy
    await rm(to, { force: true, recursive: true })
    await execFileAsync('cp', ['-a', from, to])
  }
}

/**
 * Creates `<overlayDir>` that looks like the VS Code checkout at `vscodePath`
 * but with instrumented codec modules. Returns the overlay path.
 */
export const createInstrumentedOverlay = async (vscodePath: string, overlayDir: string): Promise<string> => {
  await rm(overlayDir, { force: true, recursive: true })
  await mkdir(overlayDir, { recursive: true })
  for (const entry of await readdir(vscodePath)) {
    if (entry === 'out') {
      continue
    }
    await symlink(join(vscodePath, entry), join(overlayDir, entry))
  }
  await copyTree(join(vscodePath, 'out'), join(overlayDir, 'out'))
  for (const [relativePath, snippet] of Object.entries(instrumentedFiles)) {
    const target = join(overlayDir, relativePath)
    const original = await readFile(target, 'utf8')
    // break the hard link before writing
    await unlink(target)
    await writeFile(target, original)
    await appendFile(target, snippet)
  }
  return overlayDir
}

export const readStatsExpression = `JSON.stringify(globalThis.__vscodeIpcCodecStats ?? null)`

export interface CommandRow {
  readonly kind: 'channel' | 'rpc'
  readonly key: string
  readonly codecMs: number
  readonly encodeMs: number
  readonly decodeMs: number
  readonly bytes: number
  readonly messages: number
}

const median = (values: readonly number[]): number => {
  if (values.length === 0) {
    return 0
  }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

const round = (value: number): number => Math.round(value * 100) / 100

/**
 * Sums each command over all processes of a run (encode on one side and
 * decode on the other belong to the same message), then takes the median
 * across runs. A command missing from a run counts as zero there.
 */
export const summarizeCommands = (runs: readonly (readonly ProcessStats[])[]): readonly CommandRow[] => {
  const perRun: Map<string, { encodeMs: number; decodeMs: number; bytes: number; messages: number }>[] = []
  const keys = new Set<string>()
  for (const processes of runs) {
    const totals = new Map<string, { encodeMs: number; decodeMs: number; bytes: number; messages: number }>()
    for (const stats of processes) {
      for (const kind of ['channel', 'rpc'] as const) {
        for (const [key, entry] of Object.entries(stats[kind] ?? {})) {
          const id = `${kind}\u0000${key}`
          keys.add(id)
          const total = totals.get(id) ?? { bytes: 0, decodeMs: 0, encodeMs: 0, messages: 0 }
          total.encodeMs += entry.encodeMs
          total.decodeMs += entry.decodeMs
          // count each message once, on the sending side
          total.bytes += entry.outBytes
          total.messages += entry.outCount
          totals.set(id, total)
        }
      }
    }
    perRun.push(totals)
  }
  const rows: CommandRow[] = []
  for (const id of keys) {
    const [kind, key] = id.split('\u0000') as ['channel' | 'rpc', string]
    const pick = (field: 'encodeMs' | 'decodeMs' | 'bytes' | 'messages'): number =>
      median(perRun.map((totals) => totals.get(id)?.[field] ?? 0))
    const encodeMs = pick('encodeMs')
    const decodeMs = pick('decodeMs')
    rows.push({
      bytes: Math.round(pick('bytes')),
      codecMs: round(median(perRun.map((totals) => (totals.get(id)?.encodeMs ?? 0) + (totals.get(id)?.decodeMs ?? 0)))),
      decodeMs: round(decodeMs),
      encodeMs: round(encodeMs),
      key,
      kind,
      messages: pick('messages'),
    })
  }
  return rows.sort((a, b) => b.codecMs - a.codecMs)
}

const formatBytes = (bytes: number): string => {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MiB`
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`
  }
  return `${bytes} B`
}

export const formatCommandsMarkdown = (rows: readonly CommandRow[], runs: number, limit = 30): string => {
  const total = rows.reduce((sum, row) => sum + row.codecMs, 0)
  const byKind = (kind: 'channel' | 'rpc'): number => rows.filter((row) => row.kind === kind).reduce((sum, row) => sum + row.codecMs, 0)
  const lines: string[] = []
  lines.push('## Codec time per command', '')
  lines.push(
    `Runs: ${runs}. Median per run, summed over all processes (encode on the sender plus decode on the receiver). Total ≈ ${round(total)} ms (channel ${round(byKind('channel'))}, rpc ${round(byKind('rpc'))}).`,
    '',
  )
  lines.push('| # | Kind | Command | Codec ms | Encode | Decode | Messages | Bytes sent | Share |')
  lines.push('| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |')
  rows.slice(0, limit).forEach((row, index) => {
    const share = total === 0 ? 0 : (100 * row.codecMs) / total
    lines.push(
      `| ${index + 1} | ${row.kind} | \`${row.key}\` | ${row.codecMs} | ${row.encodeMs} | ${row.decodeMs} | ${row.messages} | ${formatBytes(row.bytes)} | ${share.toFixed(1)}% |`,
    )
  })
  lines.push('')
  return lines.join('\n')
}
