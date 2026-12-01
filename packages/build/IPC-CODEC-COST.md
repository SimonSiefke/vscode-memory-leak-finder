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

Output: `<run>.<process>.cpuprofile`, `runs.json`, `summary.json` and `summary.md`. Re-analyze an existing directory with `node packages/build/src/analyzeIpcCodecCost.ts <dir>`.

## Attribution

Each sample is attributed at most once, to the **outermost** matching frame on its stack, so recursive `serialize` calls and nested helpers are not double counted. Builtins such as `JSON.parse` and `TextDecoder` have no frame of their own and count toward the calling codec function.

| Bucket                | Frames                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `channel.serialize`   | `serialize`, `BufferWriter` `get buffer`, `createOneByteBuffer`, `writeInt32VQL` in `ipc.js`                            |
| `channel.deserialize` | `deserialize`, `readIntVQL` in `ipc.js`                                                                                 |
| `rpc.serialize`       | `serialize*`, `_serialize*`, JSON stringify helpers in `rpcProtocol.js`                                                 |
| `rpc.deserialize`     | `deserialize*`, `_deserialize*`, `parseJsonAndRestoreBufferRefs` in `rpcProtocol.js`                                    |
| `transport.send`      | `send` in the Electron IPC / MessagePort protocol files and the local extension host protocol (context, not codec time) |

## Interpretation

- Codec time is a **ceiling, not a saving**. A structured-clone transport still pays V8 serialization in `transport.send` and native deserialization on the receiving side, which runs before any JavaScript frame and is mostly invisible to the profiler. Compare total busy time of a candidate build to measure the net effect.
- Values are CPU time summed over processes that run in parallel, not wall-clock time.
- Dev builds, Xvfb and a 100 µs sampling interval inflate absolute times. Shares of busy time transfer better to product builds than milliseconds do.
