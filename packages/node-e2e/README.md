# Node.js and Bun e2e tests

Look for memory leaks in Node.js and Bun. Each scenario uses an API the way an application would, in a separate process,
and cleans up after itself. Anything that still grows is a possible leak in the runtime.

```sh
npm run e2e:node -- --only http2-matrix/plain-timeout-stream-client-session-destroy --check-leaks
```

These tests don't start VS Code and don't run in CI. Run them when needed, for example against a new Node.js version.

The [lifecycle scenarios](lifecycle-scenarios.md) exercise resource cleanup and crash recovery across 20 Node.js API groups.
The guide lists each scenario and the measure to use for it.

## Measure another Node.js version

The runner needs Node.js 24 or newer. `--node` selects the binary to measure, such as a nightly or a local build:

```sh
npm run e2e:node -- --node ~/node/out/Release/node --only '^net-matrix'
```

Scenarios report `SKIP` when the measured version doesn't support an API. Some APIs need a flag, for example
`--node-arg=--experimental-vfs` or `--node-arg=--experimental-eventsource`.

## Bun

`e2e:bun` runs the scenarios in Bun. The runner itself still needs Node.js. `--bun` selects another binary, such as a canary
or a local build:

```sh
npm run e2e:bun -- --only '^bun-serve-matrix,^http-matrix'
npm run e2e:bun -- --bun ~/bun/build/release/bun --only '^stream-matrix'
```

Scenarios in `scenarios/bun` use Bun's own APIs, such as `Bun.serve`, `bun:sqlite` and `HTMLRewriter`. Their names start with
`bun-`. The other scenarios are shared: `runtimes` in each file says where they run, and `nodeOnly` lists the ones that use
something Bun doesn't have.

Results are compared a bit differently than in Node.js:

- Heap snapshots of Bun have no source locations. Functions are counted by name and other objects by class.
- `Tick` objects and weak references are ignored, because Bun reuses or removes them later.
- `--measure memory` reads the native memory from Bun's allocator, which is exact.
- npm packages and browser scenarios are only measured in Node.js.

A finding in a shared scenario can also exist in Node.js. Run the scenario with both to see whether it is specific to Bun.

## Options

- `--only <patterns>`: comma-separated names or regular expressions. `--list` prints all names.
- `--measure <name>`: `named-function-count3` (default), `memory`, `crash` and the listener measures described below.
- `--runs <n>` and `--warmup <n>`: measured cycles (17) and cycles before the first snapshot (5).
- `--measure async-local-storage-survivors`: check which request contexts survive garbage collection in Node.js.
- `--concurrency <n>`: processes running at the same time (3).
- `--shard <i>/<n>`: run one part of the scenarios.
- `--check-leaks`: exit with code 1 when something grows.
- `--require-growth-per-run`: ignore growth that is smaller than `--runs`, such as a cache that fills up once.
- `--keep-snapshots`: keep the heap snapshots for inspection.

`--help` prints the rest.

## npm packages

Scenarios in `scenarios/npm` (Node.js) and `scenarios/browser` (headless Chrome) look for leaks in popular npm packages.
Their names start with `npm-` and they only run when selected:

```sh
npm run e2e:node -- --only '^npm-ws/'
```

The packages are not dependencies of this repository. The first run installs the versions listed in the scenario file
into `.vscode-npm-e2e-packages`, without running install scripts. `--package` replaces a version, for example to check a
fix:

```sh
npm run e2e:node -- --only '^npm-ws/' --package ws=file:/path/to/ws-8.23.4.tgz
```

Browser scenarios need Google Chrome. Set `CHROME_PATH` when it is not found.

## How it works

1. The runner starts Node.js with the inspector and runs the warmup cycles.
2. It collects garbage twice, so finalizers can run in between, and takes a heap snapshot.
3. It runs the measured cycles and takes a second snapshot.
4. The `named-function-count3` comparison reports every function or constructor whose count grew by at least the number
   of cycles. On Linux, files, sockets and pipes that stay open are reported as well.

Up to 20 scenarios of a file are screened together with one pair of snapshots. When a group grows or fails, it is split
until each responsible scenario is measured in its own process. `--group 1` measures everything separately. In a group,
growth in one scenario could be hidden by another one releasing the same kind of object, so use `--group 1` when
investigating a specific API.

A growing scenario is measured a second time with a longer wait, because some timers and caches are cleaned up lazily.

### Canvas backing store bytes

```sh
npm run e2e:node -- --measure canvas-backing-store-bytes --only 'control-canvas-backing-store-bytes/retain,control-canvas-backing-store-bytes/release' --check-leaks
```

Estimates the total backing size of live HTML and offscreen canvases using pixel width × height × four bytes. Resizing an existing canvas can trigger growth. Unallocated canvases, transferred surfaces and shared stores can cause overestimates. Pixel formats and GPU overhead can change the true allocation.

### Uncached CommonJS modules

```sh
npm run e2e:node -- --measure uncached-module-growth --only '^runtime-matrix/module-require-' --check-leaks
```

Deleting a file from `require.cache` can leave old module instances in a parent's `children` array. This Node.js
measure counts distinct loaded children whose cache entry is missing or points to a different instance. It
includes parents created by `createRequire` outside the cache. Growth in the total triggers a delayed recheck.
The JSON report lists growing filenames and up to five example parents per file. A reference from another
owner, such as a plugin's own map, is outside this measure.

### Animation frame growth

```sh
npm run e2e:node -- --measure animation-frame-growth --only 'control-animation-frame-growth/retain,control-animation-frame-growth/release' --check-leaks
```

Counts pending requestAnimationFrame callbacks. A callback leaves the count before it runs, and cancellation removes it too. A loop that reschedules itself leaves one pending callback. The browser runner installs hooks before warmup to distinguish stable loops from accumulating loops. Cached scheduling methods can bypass the hooks.

### Active timers

```sh
npm run e2e:node -- --measure active-interval-count --only 'control-active-timers/interval,control-active-timers/cleared' --check-leaks
```

Counts intervals that were not cleared. `active-timeout-count` counts timeouts that neither fired nor were cleared. Both work in
Node.js and Chrome. The hooks are installed before the warmup, so only timers created through the global functions after that are
counted. Timers from `node:timers` imports, and calls through a function that was saved earlier, are not counted.

### Abort signal listeners

```sh
npm run e2e:node -- --measure abort-signal-listener-count --only '^long-lived-signal-matrix' --check-leaks
```

Counts `abort` listeners on live AbortSignals after warmup and again after the measured cycles, without writing heap
snapshots. Works in Node.js and Chrome. Any increase that reproduces with a longer settling delay is reported.
The count is a total, so a listener removed from one signal can offset a new listener on another.
Use `--only control-abort-signal-listener` to check the measure with one new listener per cycle.

### Promise reactions

```sh
npm run e2e:node -- --measure promise-reaction-growth --only 'control-promise-reaction-growth,^async-matrix/promise-race-never$' --check-leaks
```

Compares attached promise reactions in two V8 heap snapshots. The report includes the number of source promises and the longest reaction list. Repeated races against a shared promise that never settles can grow this list even when the winners are collected. Growth in the total triggers the check. The collector depends on V8’s internal snapshot layout.

### FinalizationRegistry holdings

```sh
npm run e2e:node -- --measure finalization-registry-holdings --only 'control-finalization-registry-holdings,^finalization-registry-unregister$' --check-leaks
```

Compares V8 snapshots before and after the measured cycles. The report counts registries with reachable
registrations, registration cells, distinct held values visible as heap nodes, and bytes reachable only through
the holding edges. Removing those edges together in the analysis counts shared payloads once. Weak targets,
unregister tokens and values with another strong owner do not add to the exclusive byte count.

The Node runner rechecks increases in exclusively retained bytes after a longer wait. Cleanup can be delayed.
The estimate depends on V8's internal weak cell layout and reported self sizes. It excludes storage absent from
the snapshot. The positive control retains an array per cycle, while the paired scenario unregisters each value.

### IndexedDB connection growth

```sh
npm run e2e:node -- --measure indexeddb-connection-growth --only 'control-indexeddb-connection-growth/retain,control-indexeddb-connection-growth/release' --check-leaks
```

Tracks successful IndexedDB opens. Normal close calls, abnormal close events and collected wrappers remove connections from the count. The browser runner installs hooks before warmup. Connections opened before tracking or through cached methods are outside the count.

### Crash measure

`--measure crash` only runs the cycles, without heap snapshots, and fails when the process doesn't survive them:

```sh
npm run e2e:node -- --measure crash --only '^crash-matrix' --node ~/node/out/Release/node
```

The scenarios in `crash-matrix` use the APIs in unusual ways: arguments that resize a buffer while they are converted, callbacks
that close the object that is calling them, workers that are terminated during native work, corrupt input. Two of them need
`--node-arg=--experimental-vm-modules`. Exceptions are fine, a segmentation fault or a failed native assertion is not. Other scenarios can be used as well, for example
`--only '^worker-termination-matrix'`. Combine it with a build that uses `--enable-asan` to also find invalid memory accesses that
don't crash right away.

### HTTP agent request queues

```sh
npm run e2e:node -- --measure http-agent-queue-growth --only '^pending-operations-matrix/http-agent-max-sockets-destroy$' --check-leaks
```

Compares requests waiting for sockets across live Node.js HTTP agents, including HTTPS subclasses. The report shows the number of busy agents and queues, the longest queue and how many waiting requests were already destroyed. A larger total triggers the check. Intentional backpressure can also cause growth. Agent keys are omitted because they may contain TLS credentials.

### ES module growth

```sh
npm run e2e:node -- --measure esm-module-growth --only 'control-esm-module-growth,^runtime-matrix/module-import-cached$' --check-leaks
```

This Node.js measure compares live source text modules in two V8 heap snapshots. It counts Node's `ModuleWrap`
objects linked to a V8 `SourceTextModule`. Builtin and synthetic CommonJS wrappers are excluded. The control
imports the same file with a different query string each cycle.

The report counts instances separately and groups them by URL without credentials, queries or fragments.
Inline data URLs share the label `data:`. Unreadable URLs appear as `(unresolved)`. Growth in the total triggers
a delayed recheck. Loading new code can be intentional. The measure depends on Node and V8 snapshot internals.

### WebGL resource growth

```sh
npm run e2e:node -- --measure webgl-resources-growth --only 'control-webgl-resources-growth/retain,control-webgl-resources-growth/release' --check-leaks
```

Tracks live WebGL and WebGL2 objects by resource type through core create and delete calls. Explicit deletion, garbage collection and observed context loss remove entries. Extension-specific factories and calls through cached methods can bypass the hooks. The result counts wrappers and does not estimate GPU memory. The browser runner starts tracking before warmup and flags an increase in any resource type.

### EventEmitter listeners

```sh
npm run e2e:node -- --measure event-emitter-listener-growth --only '^long-lived-destination-matrix' --check-leaks
```

Compares each Node.js EventEmitter present after warmup with the same emitter after the measured cycles.
A listener removed from one emitter cannot hide growth on another. New emitters and collected emitters are excluded.
The runner rechecks positive growth with a longer settling delay. Try `--only control-event-emitter-listener`
to see one callback registered repeatedly on a single emitter.

The JSON report lists every growing emitter and event pair. Each row includes up to ten observed registration sites
for callbacks still present. A callback registered at several sites may have been removed from some of them.
Calls through cached methods can lack a location. The temporary registration hooks add stack capture overhead.

### WebGPU resource growth

```sh
npm run e2e:node -- --measure webgpu-resources-growth --only 'control-webgpu-resources-growth/retain,control-webgpu-resources-growth/release' --check-leaks
```

Tracks live WebGPU buffers, textures and query sets by type. The hooks exclude collected wrappers and objects explicitly destroyed individually or through their device. The result counts wrappers, so it cannot confirm GPU memory usage or implicit device loss. The control needs a working WebGPU adapter. Set `CHROME_WEBGPU_SWIFTSHADER=1` to opt into software WebGPU for trusted local test pages on Linux. The browser runner starts tracking before warmup and flags an increase in any resource type.

### Memory measure

`named-function-count3` only counts functions and class instances. `--measure memory` compares the JavaScript heap, external
memory and the resident set size over three windows of up to 3,000 cycles each, and reports bytes per cycle:

```sh
npm run e2e:node -- --measure memory --only '^sqlite-v8-matrix'
```

It also finds native memory, strings, plain objects, and objects kept by V8's compilation cache, which is cleared when a heap
snapshot is taken. It doesn't show what is leaking, and it is noisier: source code that is different in every cycle grows until
V8 ages its caches. Browser scenarios are not supported. Heap growth below 200 bytes
per cycle is not reported, so use the default measure for small leaks.

To rule out memory that is only released late, run the suspicious code in a loop with `--max-old-space-size=100`. A real leak in
the JavaScript heap runs out of memory.

Growth is a hint, not proof. Objects can be kept on purpose, for example modules in the module cache, or be released
later. Confirm a finding with a small script that doesn't use this runner, and with more `--runs`.

Results are written to `.vscode-memory-leak-finder-results/<runtime>/<measure>`. `npm run build-charts` renders
them as charts.

Some scenarios are skipped without `--node-arg=--experimental-vm-modules` and `--node-arg=--experimental-eventsource`.

### Fetch body survivors

```sh
npm run e2e:node -- --measure fetch-body-survivors --only 'control-fetch-body-survivors,^long-lived-signal-matrix/fetch-cancel-body$' --check-leaks
```

Counts distinct unread bodies on live Response objects after garbage collection in Node.js or Chrome. This includes constructed responses and clones. The report also shows locked unread streams. Consumed, cancelled and null bodies are excluded. The measure cannot see a stream if its Response wrapper is gone.

### AsyncLocalStorage survivors

```sh
npm run e2e:node -- --measure async-local-storage-survivors --only '^long-lived-destination-matrix/(pipe-end|pipeline)$' --check-leaks
```

This Node.js measure runs each measured cycle with a fresh `AsyncLocalStorage` store, like the request context
of an HTTP server. The runner keeps only weak references to the stores. After the settling delay and two garbage
collections, it counts surviving stores before teardown. Warmup cycles are excluded. No heap snapshots are needed.

The JSON field `asyncLocalStorageSurvivors` lists the scenario name, survivor count and one-based cycle numbers.
For example, `survivingCycles: [3]` means only the third measured store was still reachable. Use `--group 1` for
a separate JSON file per scenario. Any survivors trigger a repeat with a longer settling delay. If stores survive
again, `--check-leaks` exits with code 1. A bounded cache or intentionally pending work can also retain a store.
Compare different run counts to see whether retention grows.

Use `--only control-async-local-storage` to verify the measure. It deliberately keeps one context snapshot per cycle.

## Add a scenario

Add `scenarios/<name>.ts` with an exported `run` function and optional `setup`, `teardown` and `skip`, or add an entry to
the `scenarios` record of a `*-matrix.ts` file. One call of `run` is one cycle.

- Await the end of the operation, such as the `close` event. Don't use fixed delays.
- Use distinct file names, because the scenarios of a group share a temporary working directory.
- Export `runtimes = ['node', 'bun']` when the scenario works in both. The default is Node.js only. A matrix file can list
  exceptions in `nodeOnly`. Files in `scenarios/bun` only run in Bun.
- Use `longLivedSignal` to check that finished operations remove their abort listeners.

Scenarios for npm packages export the versions as `packages` and get the packages in `load`. Don't import them at the
top of the file, because listing the scenarios must work without installing anything:

```ts
export const packages = { ws: '8.23.4' }
let WebSocketServer: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ WebSocketServer } = await importPackage('ws'))
}
```

Browser scenarios list the import paths in `imports` when they differ from the package names.

`control-retained-function` leaks on purpose, to check the measurement itself. It only runs when selected by name.
