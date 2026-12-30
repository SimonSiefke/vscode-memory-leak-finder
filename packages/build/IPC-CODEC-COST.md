# IPC codec cost

Estimates an upper bound for VS Code IPC encode/decode work: how much sampled CPU time would disappear if the JavaScript-side serialization of channel IPC (`vs/base/parts/ipc/common/ipc.ts`) and extension-host RPC (`rpcProtocol.ts`) cost nothing.

Run on Linux against a **VS Code dev build** (a checkout with `out/` compiled and `.build/electron` downloaded). Product builds are minified, so their function names cannot be classified.

```sh
xvfb-run -a node packages/build/src/measureIpcCodecCost.ts \
  --vscode-path /path/to/vscode \
  --runs 10 \
  --label baseline \
  --out /tmp/ipc-codec-cost-baseline
```

Options: `--duration` (ms from launch, default `20000`), `--sampling-interval` (µs, default `100`), `--workspace` (folder to open instead of the generated fixture). `IPC_CODEC_DEBUG=1` logs inspector attach events.

Each run uses fresh user data and extensions directories and opens a small generated workspace. Main, shared process, extension host and pty host are launched with `--inspect-brk-*`; profiling starts before `Runtime.runIfWaitingForDebugger` releases them. The renderer is captured through browser-level `Target.setAutoAttach` with `waitForDebuggerOnStart`, so its profile also starts before the first script. The pty host only starts when a terminal opens and is usually reported as missing. The window is a fixed duration from launch, not a startup marker; `runs.json` records the workbench `code/*` performance marks so you can check that startup finished inside the window.

Additional options: `--instrument` (see below) and `--start-index` (number of the first run, so a shell loop can interleave single runs of several variants into their own output directories; `runs.json` accumulates).

Output: `<run>.<process>.cpuprofile`, `runs.json`, `summary.json` and `summary.md`. Re-analyze an existing directory with `node packages/build/src/analyzeIpcCodecCost.ts <dir>`.

## Attribution

Each sample is attributed at most once, to the **outermost** matching frame on its stack, so recursive `serialize` calls and nested helpers are not double counted. Builtins such as `JSON.parse` and `TextDecoder` have no frame of their own and count toward the calling codec function.

| Bucket                | Frames                                                                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `channel.serialize`   | `serialize`, `BufferWriter` `get buffer`, `createOneByteBuffer`, `writeInt32VQL`, `transformStructuredCloneData` (structured-clone transport) in `ipc.js` |
| `channel.deserialize` | `deserialize`, `readIntVQL`, `deserializeStructuredCloneMessage` in `ipc.js`                                                                              |
| `rpc.serialize`       | `serialize*`, `_serialize*`, JSON stringify helpers in `rpcProtocol.js`                                                                                   |
| `rpc.deserialize`     | `deserialize*`, `_deserialize*`, `parseJsonAndRestoreBufferRefs` in `rpcProtocol.js`                                                                      |
| `transport.send`      | `send` in the Electron IPC / MessagePort protocol files and the local extension host protocol (context, not codec time)                                   |

## Interpretation

- Codec time is a **ceiling, not a saving**. A structured-clone transport still pays V8 serialization in `transport.send` and native deserialization on the receiving side, which runs before any JavaScript frame and is mostly invisible to the profiler. Compare total busy time of a candidate build to measure the net effect.
- Values are CPU time summed over processes that run in parallel, not wall-clock time.
- Dev builds, Xvfb and a 100 µs sampling interval inflate absolute times. Shares of busy time transfer better to product builds than milliseconds do.

## Per-command breakdown (`--instrument`)

CPU profiles cannot say which channel command a sample belongs to. With `--instrument`, the harness launches a temporary overlay of the checkout (everything symlinked, `out/` hard-linked or copied) in which `ipc.js` and `rpcProtocol.js` get a snippet appended. Running inside those modules, it rebinds `serialize`/`deserialize` and wraps `ChannelServer`/`ChannelClient` and `MessageIO`/`RPCProtocol` methods, timing each message with `performance.now()`:

- channel IPC: encode = `send` minus `sendBuffer`; decode = the header and body `deserialize` calls of `onRawMessage`/`onBuffer`; keyed by `<channel>.<command>` (responses and events are matched to their request id)
- extension-host RPC: `MessageIO` (de)serialize methods, keyed by `<Proxy>.<method>`, replies as `<Proxy>.<method> (reply)`

`IPCClient` attaches a `ChannelClient` and a `ChannelServer` to the same protocol and both fully decode every message, dropping the other's. Those decodes are reported as `(discarded by ChannelServer)` / `(discarded by ChannelClient)`.

Each process's totals are written to `<run>.<process>.ipc-stats.json`, summarized per command in `commands.json` and `summary.md`. The instrumentation adds overhead; do not compare its CPU profiles with uninstrumented runs. The checkout itself is not modified.

## Comparing builds

```sh
node packages/build/src/compareIpcCodecCost.ts <baseline-dir> <candidate-dir> --out comparison.md
```

Reports per process and summed over processes the median busy, codec and transport time, the change of medians, and a seeded 95% bootstrap interval. **Busy time is the net measure**: a structured-clone transport moves work into native serialization, and native deserialization on the receiving side has no JavaScript frame. Interleave the variants' launches and include an A/A control (a second directory of baseline runs) to see the noise floor. Build both variants the same way (e.g. both with `node build/next/index.ts transpile`).
