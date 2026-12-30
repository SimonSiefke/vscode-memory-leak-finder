# VSCode Memory Leak Finder

Find memory leaks in vscode to improve robustness and performance.

See the [`docs` package documentation](packages/docs/README.md) for the full
documentation index.

### Large Performance Measure

See the [`large-benchmark` package documentation](packages/large-benchmark/README.md)
for workflow usage, benchmark coverage, requirements, and local examples.

## Find leaks with an AI agent

```sh
npx skills add SimonSiefke/vscode-memory-leak-finder
```

Then ask your agent to find and fix memory leaks in a repository. See [`skills`](skills/README.md).

## Quickstart

```sh
git clone git@github.com:SimonSiefke/vscode-memory-leak-finder.git &&
cd vscode-memory-leak-finder &&
npm run install:ci &&
npm run e2e
```

## Electron e2e tests

Measure a standalone Electron app's main process, with a cached runtime and workspace:

```sh
npm run e2e:electron -- --only window-open-close --measure named-function-count3 --runs 5 --check-leaks
```

See [Electron e2e documentation](packages/electron-e2e/README.md) for cache behavior,
process verification, results, and adding scenarios.

## Node.js and Bun e2e tests

Look for memory leaks in Node.js core APIs such as `http`, `http2`, `net` and `fs`, with any Node.js binary, and in Bun:

```sh
npm run e2e:node -- --only '^http2-matrix'
npm run e2e:bun -- --only '^bun-serve-matrix'
```

See [Node.js and Bun e2e documentation](packages/node-e2e/README.md). These scenarios run on demand and are not part of CI.

## Edit telemetry snapshots

See [edit telemetry snapshot coverage](packages/docs/site/scenarios/edit-telemetry-document-snapshots.md)
for a development-build scenario that verifies consumed document snapshots are
collected while the edited document remains open.

## Language-server processes

On Linux, `--inspect-process` can measure a Node child of the VS Code instance under test. The HTML completion scenario verifies that the HTML language server provides the `span` completion and then measures its heap. The Linux PR job runs this command:

```sh
node packages/cli/bin/test.js --only html-completion --run-skipped-tests-anyway --enable-extensions --inspect-process htmlServerMain --measure named-function-count3 --check-leaks --measure-after --runs 2 --workers 1
```

HTML results are written under `.vscode-memory-leak-finder-results/process/htmlServerMain/`. If a long checkout path prevents VS Code from opening its Linux IPC socket, set `XDG_RUNTIME_DIR` to a short, private directory before running the command.

For the JSON language server, run:

```sh
node packages/cli/bin/test.js --only json-hover --run-skipped-tests-anyway --inspect-process jsonServerMain --measure named-function-count3 --check-leaks --measure-after --runs 37
```

Activate the language server during scenario setup or warm-up before measurement. The harness checks process ancestry, rejects ambiguous matches, and verifies the inspector's PID before capturing its heap. It uses an existing inspector or enables the selected Node process's inspector with `SIGUSR1`. Results are written under `.vscode-memory-leak-finder-results/process/jsonServerMain/`.

Use `--inspect-extensions` in a separate run to measure the extension host. That heap does not include a language server running in a separate process. The JSON scenarios also include `json-document-schema-churn`, which uses distinct document and schema URIs, checks hover and diagnostic updates, and removes the generated files after closing the editor.

The JSON scenarios share a provider-dependent setup that is excluded in CI. Run them locally with `--run-skipped-tests-anyway`; this flag preserves CI exclusions. Diagnostic assertions filter to the document under test so unrelated workspace problems do not affect the result.

## Sharding

Split the selected test files across parallel jobs with the Jest-compatible, one-based `--shard=<index>/<count>` option:

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure promises-with-stack-trace --shard=1/2
node packages/cli/bin/test.js --cwd packages/e2e --measure promises-with-stack-trace --shard=2/2
```

Each test file belongs to exactly one shard. Results from separate jobs can be downloaded into directories whose names start with
`vscode-memory-leak-finder-results-linux-` and combined with:

```sh
node packages/build/src/mergeArtifacts.ts
```

<!--  -->

## Performance lab

The performance lab runs isolated user-action benchmarks against local VS Code
builds. The primary clock runs in the renderer: it starts on the Enter keydown,
records complete DOM readiness, and records paint after two animation frames.
Linux `perf` counters are secondary scorecards. Profiles and targeted work
tracking run separately.

The editor pilot has two scenarios:

- `editor-open-text-file-cold-performance`: first text editor in a fresh process.
- `editor-open-text-file-warm-performance`: one excluded warm-up, followed by one
  measured editor open in a fresh process.

Both prepare Quick Open and wait for a quiet renderer before measurement. They
measure Enter-to-DOM-ready and Enter-to-painted-content, then validate and close
the editor after measurement. Performance runs also disable the core agent host
and built-in AI features. Every scoring sample records its process tree and is
invalid if bundled Copilot still starts.

Create a 20-sample baseline:

```sh
npm run performance-lab -- baseline \
  --vscode-path /path/to/code-oss \
  --vscode-source-path /path/to/vscode \
  --scenario editor-open-text-file-warm-performance
```

Run a 12-block randomized ABBA/BAAB quick comparison. Confirmation uses 50
blocks, which produces 100 samples per revision:

```sh
npm run performance-lab -- compare \
  --baseline-vscode-path /path/to/baseline/code-oss \
  --baseline-vscode-source-path /path/to/baseline/vscode \
  --candidate-vscode-path /path/to/candidate/code-oss \
  --candidate-vscode-source-path /path/to/candidate/vscode \
  --scenario editor-open-text-file-warm-performance \
  --tier quick \
  --blocks 12 \
  --collect-work \
  --track-include 'vs/editor/contrib/inlineCompletions/' \
  --track-include 'vs/workbench/contrib/inlineCompletions/' \
  --goal latency:-50%
```

Collect source-mapped hotspot and call-edge reports without contaminating the
scoring samples:

```sh
npm run performance-lab -- diagnose \
  --baseline-vscode-path /path/to/baseline/code-oss \
  --baseline-vscode-source-path /path/to/baseline/vscode \
  --candidate-vscode-path /path/to/candidate/code-oss \
  --candidate-vscode-source-path /path/to/candidate/vscode \
  --scenario editor-open-text-file-warm-performance
```

Each command writes `experiment.json` plus raw counter/profile artifacts under
`.performance-lab`. The report includes build and machine identity, the pinned
harness/scenario hashes, distributions and confidence intervals, semantic VS
Code phase timings, process IDs, ranked original-source hotspots, an
Amdahl-style ceiling, escalation recommendations, and the final keep/reject
verdict. A run is rejected if the harness changes while it is executing.

The `Editor Performance` GitHub Actions workflow builds both revisions in every
hosted runner, measures them in that same runner, and aggregates only
within-runner blocked effects. Quick runs use three replicas; confirmation and
scheduled identical-build calibration use five. Results are classified as
`inconclusive`, `proxy-win`, `ux-confirmed`, `rejected`, or `invalid`.

Before optimizing, run an identical-build A/A comparison for the requested
goal. The lab records executable, workbench bundle, source commit, dirty state,
and source-map fingerprints. It rejects mismatched clean source/build commits
and invalidates an A/A run whose confidence interval cannot detect the requested
effect. Identical-build calibration and already rejected/invalid scoring runs
skip tracked-work collection.

Future optimization agents should follow
[`packages/performance-lab/AGENTS.md`](packages/performance-lab/AGENTS.md). In
particular, they must stop scoring when semantic `code/*` phase marks are
missing or a forbidden process is present. An otherwise valid but underpowered
local A/A may enter deterministic mechanism exploration: collect three stable
narrowly source-mapped samples, estimate the ceiling, save and revert small
candidate patches, and send only a sufficiently large compatible batch to
hosted timing. Deterministic evidence alone is never described as a speedup.

## Measures

### AbortSignalListenerCount

Counts registered `abort` listeners across live AbortSignals in the inspected JavaScript context. A single
long-lived signal can retain callbacks from completed operations while `abort-signal-count` stays constant.
The measure uses the inspector in Chromium and Node.js and releases the queried objects after each sample.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure abort-signal-listener-count --only base
```

### DuplicateCode

Find structurally identical functions and methods in existing JavaScript bundles without launching VS Code or running an e2e test:

```sh
node packages/cli/bin/test.js --measure duplicate-code --source-file /path/to/workbench.desktop.main.js
# Or locate the workbench bundle inside an existing installation:
node packages/cli/bin/test.js --measure duplicate-code --vscode-path /path/to/VSCode-linux-x64
```

Repeat `--source-file` to compare multiple bundles, including duplicates across files. Inputs are deduplicated by real path and scanned sequentially in separate workers with a 1.5 GiB heap limit. Acorn parses without tokens, comments or per-node locations; scope analysis processes one function body at a time. Each file still needs to fit in memory. A parse or worker failure fails the command without writing a partial report. Use `--source-type script` for classic scripts; the default is `module`, suitable for the workbench bundle.

Function names, parameter names and local binding names are normalized, including shadowed variables and destructuring. For example, `function add(a,b){return a+b}` matches `const addition=(x,y)=>x+y`. Concise arrow bodies are treated as return statements. Operators, literal values, parameter order, property names, async/generator behavior, strict mode and captured binding identity are preserved. Functions affected by direct `eval` or `with` are skipped and counted.

The JSON report defaults to `.vscode-duplicate-code/results.json`; override it with `--duplicate-code-output /path/to/report.json`. It includes total functions scanned, skipped functions, duplicate counts and groups sorted by duplicate source bytes, highest first. Each occurrence has `file`, `originalName`, `name`, `bytes`, `originalFile`, and `preview`. Both file fields include one-based line and column as `<file>:<line>:<column>`; `bytes` is the UTF-8 source size. `duplicateBytes` sums the group sizes excluding its largest occurrence; nested groups can overlap, so these values are ranking estimates rather than additive savings.

Original locations are resolved automatically from `sourceMappingURL` comments (relative files, file URLs, HTTP(S), or inline maps), falling back to a sibling `.js.map` file when no directive exists. Leading `../` and `./` segments are removed from original paths, so workbench locations appear as `src/vs/<path>:<line>:<column>`. `originalFile` is `null` when no location is available; `originalName` is `null` when the map does not provide a name. Each file's `sourceMap` summary records its status, requested occurrences, and mapped count.

`preview` shows a source excerpt starting at the mapped original position, limited to five lines and 300 characters. It stops at obvious short-function boundaries where possible; long functions are truncated. Previews use the map's embedded `sourcesContent` and are `null` when unavailable. Requested positions are grouped by source and processed in line order, scanning each requested source once without parsing original ASTs, splitting whole files into lines, or retaining line indexes. No additional files are read or downloaded for previews.

Only occurrences in duplicate groups are looked up, using one consumer and one batch per bundle after the AST workers exit. Map workers run sequentially, release their consumers, and never build a JavaScript array of all mappings or write embedded sources to disk. HTTP(S) maps are streamed to `.vscode-source-maps/duplicate-code/` and cached by URL. Maps have a 128 MiB input limit, downloads have a 60-second timeout, and workers have a 1.5 GiB JavaScript heap limit; native source-map/WASM memory adds to process RSS. Missing, malformed, oversized maps or failed map workers leave the generated report usable and record the reason. Use `--no-source-maps` to disable resolution and downloads.

Results identify refactoring candidates, not proven interchangeable runtime values. Function identity, reflection (`name`, `length`, `toString`), construction behavior and call sites still need review. Captures from distinct bindings are kept separate even if their names or values happen to match; lexical receivers, private fields and `super` are compared conservatively.

### RetainedSubstrings

Finds large flat string parents (at least 64 KiB of snapshot shallow size) retained through V8 sliced strings. Reports each parent once, its bytes, slice count, and up to eight example slices with shortest strong paths from the snapshot root. Parents with independent strong references are identified separately. Removing all slice-to-parent edges and checking reachability establishes whether the slices collectively provide the only strong paths to a parent.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure retained-substrings --only base
```

Positive growth in parent bytes reachable exclusively through slices signals a suspected leak. This measures parent footprint, not guaranteed savings from copying substrings: slice lengths and offsets are not available reliably, and keeping a slice may be intentional. Shared parents are counted once; weak edges and non-root shortcut edges do not establish retention. Only flat parents exposed as `string` nodes are counted; rope strings and external backing storage not included in shallow size are outside coverage.

Reports show the 50 largest parents, with complete totals even when details are truncated. Paths include at most 32 segments nearest the slice, with an explicit truncation flag, and snapshot names are limited to 80 characters. V8 may label slices simply `(sliced string)`; actual substring contents, lengths, and offsets are not reconstructed. Before/after snapshots are parsed sequentially and removed after comparison, including failed comparisons.

### PendingPromisesWithRetainers

Finds pending Promises added during a test and reports their shortest strong path from a GC root, together with per-path counts and retained bytes. Inspector query handles are released before the final heap snapshot.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure pending-promises-with-retainers --only base
```

### RetainedBytesBySource

Ranks allocation sources by the bytes they still own after garbage collection. Source-map-aware results include surviving allocation count, dominated object count, and retained bytes.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure retained-bytes-by-source --only base
```

### NativeContextCount

Measures live V8 native contexts from before and after heap snapshots. A growing count can reveal leaked windows, workers, realms, or VM contexts.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure native-context-count --only base
```

### ActiveAsyncResourcesWithStackTraces

Tracks Node async resources created during the test and reports resources that remain active, grouped by resource type and creation stack. The tracker stores metadata only and removes its hook during capture.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure active-async-resources-with-stack-traces --only base
```

### ObjectShapeDifference

Compares V8 object shapes before and after a test. Results identify constructor, prototype, elements kind, descriptor names, shape-count delta, and live-instance delta.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure object-shape-difference --only base
```

### ObjectShapeCount

Measures live V8 object-shape nodes in heap snapshots. CI collects before/after counts for each scenario. `npm run build-charts` generates `object-shape-count.svg` on the main charts page, showing the after count in scenario order.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure object-shape-count --only base
npm run build-charts
```

### ObjectUrlCount

Spies on `URL.createObjectURL` and `URL.revokeObjectURL` from renderer startup and reports cumulative call counts plus the number of created object URLs that are still active after each test.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure object-url-count --only base
```

### MemoryCity

Captures allocation-aware renderer and extension-host heap snapshots, computes
source-mapped retained ownership, and generates the interactive VS Code Memory
City visualization.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure memory-city --only base
```

Build or preview the standalone viewer:

```sh
npm --prefix packages/visualizations run build
npm --prefix packages/visualizations run dev
```

### ChromiumMemoryDump

Captures two detailed Chromium MemoryInfra snapshots around a browser scenario. The informational result compares per-process private footprint and detailed allocator paths, retains normalized allocator attributes and ownership edges, and reports trace completeness without storing the full raw trace. Because allocator paths are hierarchical, their sizes are not additive.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure chromium-memory-dump --only base
npm run build-charts
```

The generated process and allocator charts are written to `.vscode-charts/chromium-memory-dump-processes` and `.vscode-charts/chromium-memory-dump-allocators`.

To catch transient peaks between the two endpoints, set `CHROMIUM_MEMORY_DUMP_PERIODIC_INTERVAL_MS` to an integer from 250 to 60000. Chromium then also records light MemoryInfra dumps at that interval. The two detailed dumps are still the only comparison endpoints, and light allocators are never compared with detailed ones. When both detailed dumps exist, the result gains a `periodic` object with `requestedIntervalMs`, `sampleCount`, `medianIntervalMs`, `outsideEndpointWindowCount` (light dumps before the first or after the last detailed dump, which are excluded), the per-sample total private footprint of the process tree, and, per process, sampled `privateFootprintBytes` (`first`, `last`, `min`, `max`) and `peakResidentSetBytes` (`max`, `resettable`).

```sh
CHROMIUM_MEMORY_DUMP_PERIODIC_INTERVAL_MS=500 node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure chromium-memory-dump --only base
```

Sampled private footprint can miss spikes shorter than the interval. Chromium resets the kernel peak RSS after each dump, so `peakResidentSetBytes.max` is a true per-process high-water mark for the window only when `resettable` is `true`; otherwise it is the peak since the process started. Peak RSS values belong to different instants and must not be added across processes or to private footprint. Each light dump of a typical VS Code window adds about 1 MiB to the trace, and the trace is still limited to 256 MiB. Choose an interval that gives roughly 100 samples or fewer for the scenario. Without the variable, the trace configuration and the result are unchanged.

### StringsWithLocations

Reports positive growth in live string objects, grouped by string text and the closest available retaining source location. `count` is the added object count (`afterCount - beforeCount`); results sort by descending `count`, with stable tie ordering. Equal text at different locations remains separate, and multiple references to one string do not inflate the count.

A shared breadth-first traversal finds the nearest located closure or container along strong retaining references through contexts, objects, arrays, and collections. It ignores weak links and prototype/compiler metadata paths when assigning a location. Equal-distance ties use generated source location order. Available source maps resolve locations before grouping and comparison; otherwise generated locations are used. Output locations use one-based lines and columns.

These are inferred retaining locations, rather than string allocation sites or proof of a leak. A string need not belong to any surviving closure: top-level strings use a retaining container's location when available. For otherwise unlocated error stacks (for example, console strings held by native DevTools handles), the first frame in the stack provides a fallback. It propagates only through that stack's rope/slice components, preserves actual retaining locations, and includes `locationKind: "stack-frame"` so it cannot be mistaken for a retaining location. If neither source is available, `location` remains `null`. Flat string text comes from the snapshot; concatenated values are reconstructed up to 65,536 UTF-16 code units. Sliced strings, cyclic/incomplete ropes, and larger reconstructed ropes use `string: null`, `stringType`, and `heapObjectId`; they compare by object identity and are not merged as equal text. Snapshot text truncation and external data remain limits of the available evidence.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure strings-with-locations --only base
npm run build-charts
```

Each entry includes `string`, `location`, `sourceLocation`, `count`, `beforeCount`, and `afterCount`, plus `originalLocation` when mapped. For example, `{ "string": "terminal output", "location": "src/terminal.ts:42:7", "sourceLocation": "bundle.js:1:120", "originalLocation": "src/terminal.ts:42:7", "count": 37, "beforeCount": 1, "afterCount": 38 }`. The chart uses a wider label column, with single-line labels in the form `"<string>" at <location>`. Long lines are clamped with a middle ellipsis; hovering a bar reveals full text and location. Numeric path segments are grouped for display: `/<terminal-window>/25` and `/<terminal-window>/26` at the same location share the pattern `/<terminal-window>/\d+`. Digits in names, versions, and source line/column positions are preserved. Short hashes (4–6 ASCII letters or digits, with at least one letter) at the same known location share a `"<short hash>"` chart row. All-letter values also qualify; purely numeric strings and strings with unknown locations stay separate. `getGroupKey` also keeps location provenance and unavailable object identities separate. Chart bars sum the positive added counts of their member groups; normalization does not change the exact-text before/after comparison or the raw JSON results. Tooltips show up to five original values and the number of distinct values. Stack-derived locations are labeled “stack frame.” Standalone exact `"NaN"`, `"0"`, `"4294967040"`, `"Infinity"`, and `"-Infinity"` string values are omitted from the chart, with an omitted-entry count. The chart also omits exact `"BigInt"`, `"Circular"`, and `"[Circular]"` values, strings starting with `"[BigInt "`, and messages containing `"Renderer reported VERY LONG TASK"` or `"perf] SLOW task detected"`. They remain in the raw measurement and leak comparison; components belonging to a collapsed stack remain included in that stack’s count.

New captures also include optional `stackCounts` partitions, derived from the heap's actual rope/slice references. The chart collapses a complete error stack and its components into one row per stack and location. Labels show the first frame where stacks at the same location differ. Each bar still counts added string objects; its tooltip separates complete stack strings from component strings and shows the full stack. Identical text in distinct component objects can contribute to different stacks. Objects physically shared by different stacks stay uncollapsed, as do partitions whose movement between stacks cannot explain the exact net growth. The exact-text measure comparison and raw string values remain unchanged. Historical result files without this metadata retain their existing rows. Browser, Node, and worker targets are supported.

### StringObjectCount

Counts live V8 string objects in before/after heap snapshots, including flat (`string`), concatenated (`concatenated string`), and sliced (`sliced string`) nodes. Separate objects with identical text count separately; multiple references to one object count once. Unlike `string-count`, which counts snapshot string-table entries (including metadata), this counts string heap nodes.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure string-object-count --only base
```

### StringObjectBytes

Sums the snapshot `self_size` bytes of the same string nodes, including node overhead. This is the total shallow string footprint exposed by the snapshot, not text length or a sum of retained sizes. Shared parents and rope components count once as individual nodes; external backing storage omitted from `self_size` is outside coverage.

Both string object measures support browser, Node, and worker targets, return numeric `before` and `after` values, and flag positive growth as a suspected leak. Measure the process holding the strings. Generated charts show the baseline in black and growth in red, with count or byte labels.

The main `index.html` also includes line charts of the absolute after-test totals versus test case index, matching the object-count overview. These are `.vscode-charts/string-object-count.svg` and `.vscode-charts/string-object-bytes.svg`; per-test bars remain in the corresponding subfolders.

Linux CI uses the standard eligible test selection for each measure, keeps the application running between test cases, and merges both artifacts into the published chart site.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure string-object-bytes --only base
npm run build-charts
```

### EventEmitterListenerGrowth

Use `event-emitter-listener-growth` on a Node.js target to find events that accumulate listeners on the same
emitter. Each row gives the emitter class, an ID local to the measurement, event name, before and after counts,
growth and observed registration sites. For example, to inspect the extension host, run

```sh
node packages/cli/bin/test.js --cwd packages/e2e --inspect-extensions --measure event-emitter-listener-growth --check-leaks --measure-after --only base
```

Only emitters alive at the baseline and final sample are compared. The measure temporarily wraps Node's
`on`, `addListener` and `prependListener` to collect stack locations. Listener counts come from the emitter itself.
This measure applies to Node's EventEmitter, including streams. VS Code's own Emitter uses a different implementation.

### ArrayBufferBytes

Measures the native backing-store bytes retained by live `ArrayBuffer` objects. The result includes before, after, and delta byte and backing-store counts.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure array-buffer-bytes --only base
```

### SmallViewsPinningBuffers

Finds large backing stores kept alive by small typed arrays, DataViews or Node Buffers. For example, a 32-byte subarray may retain an 8 MiB buffer. A 32-byte copy can release the original once all other references are gone.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure small-views-pinning-buffers --only '^editor-open.ts'
```

This diagnostic works on browser, Node and worker targets. Each capture takes a heap snapshot before obtaining inspector handles. It follows strong edges to the views, checks which backing stores remain reachable when view-to-buffer edges are omitted, then reads view offsets and lengths from the live objects. When a renderer declines to resolve a view directly, the collector tries its owning data property and verifies the exact snapshot ID. A missing or replaced view leaves the range unknown. Overlapping byte ranges count once.

The report shows a representative owner path per store. `pinnedBytes` sums uncovered bytes only where the views cover at most one eighth of the store and no independent retaining path was found. `delta` compares that estimate before and after the scenario. Intended reuse or later access through `.buffer` can make those bytes useful, so the measure always reports `isLeak: false`.

- `independent` means the buffer remains reachable through another strong path. `shared` identifies shared storage and `possiblePool` flags pool-sized Node Buffers conservatively. All three are excluded from the estimate.
- Only native `system / JSArrayBufferData` nodes of at least 64 KiB with visible V8 buffer edges are eligible. The largest 256 stores are examined and `omittedStores` reports the rest. The collector reads at most 4,096 views per capture. A group that exceeds the budget, disappears or changes size during inspection has `unknown` coverage and is excluded.

### PerformanceMarkCounts

Measures the number of native Chromium `PerformanceMark` objects before and after a browser scenario. The generated chart shows the initial count in black and growth in red.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure performance-mark-counts --only base
npm run build-charts
```

### PerformanceMarkBytes

Measures the native self-size bytes retained by Chromium `PerformanceMark` objects before and after a browser scenario. The generated chart shows the initial bytes in black and growth in red.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure performance-mark-bytes --only base
npm run build-charts
```

### DuplicateObjectGraphs

Finds structurally identical plain-object graphs, such as `{x: 1}` and a separate `{x: 1}`. Property order is ignored; prototypes, cycles and shared-reference topology are preserved. A shared child differs from two separate equal children. SHA-256 fingerprints select candidate groups, then iterative graph verification checks every match, including hash collisions.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure duplicate-object-graphs --only '^editor-open.ts' --runs 1
```

The snapshots capture numeric property values. Objects with omitted indexed storage, accessor pairs or ambiguous symbol keys are treated as opaque, as are arrays, functions, symbols, BigInts, weak collections, Maps, Sets, class instances and native objects. Opaque values match by snapshot identity rather than description: two wrappers referencing the same symbol or WeakMap can match; wrappers referencing different ones cannot. Short complete strings and available numeric values compare by value. Long, truncated and rope strings, missing numeric values and ambiguous floating-point zero stay opaque. Property descriptor flags and insertion order are outside this data-equivalence measure.

Reports exclude empty-object groups and rank groups by `duplicateCount`, with duplicate bytes breaking ties. Each group includes its count, duplicate count, duplicate bytes and a bounded JSON preview with plain strings, nested objects and arrays. Cycles, depth limits and opaque values use string placeholders. Fingerprints and heap node IDs are kept internally. Arrays remain opaque for matching even though their contents can be previewed. Empty objects still participate in nested graph comparisons and shared-reference checks.

The measure compares overall redundant object bytes before and after. A leak is an increase in that total. Bytes count the shallow sizes of duplicate nonempty plain-object nodes, keeping the smallest instance in each group. Referenced strings, backing stores and opaque values are excluded, and nested object nodes are counted once rather than summing overlapping retained graphs. This estimates duplicate footprint, not bytes guaranteed reclaimable by merging objects; equivalent roots can share or overlap the same physical graph.

Acyclic hashes are computed bottom-up once; cyclic dependencies use eight bounded refinement rounds followed by exact verification. Hash lookup is expected constant time, while hashing and checking a graph still depend on its size. Work limits bound object count and verification visits; exceeding them produces an explicit error instead of comparing partial totals. The internal analyzer exposes `complete`, statistics and limits for offline diagnostics. Default limits are 500,000 analyzable objects, 4,096 properties per object, 50,000 nodes per verification and 20 million verification steps. Snapshots are streamed and analyzed sequentially to bound memory, and shared graph details are not repeated in the report.

### DeadClosureVariables

Finds variables retained in closure contexts that no surviving closure can access, using the embedded V8 scope metadata analyzed by Chrome DevTools. Reports only function locations whose dead retained bytes increased, sorted by byte growth. Each row includes the closure name, before/after closure counts, `beforeDeadBytes`, `deadBytes`, `delta`, generated `sourceLocation`, and source-mapped `originalLocation` / `originalName` when a source map is available. `beforeDetails` and `afterDetails` contain only `{deadBytes}`. A leak is an increase in the overall dead-byte total between snapshots.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure dead-closure-variables --only base
```

To report the overall dead closure variables in the final snapshot, including unchanged and shrinking function groups, select `dead-closure-variables-total`. Its `closures` rows are sorted by `deadBytes` descending, while before/after totals and deltas remain available. The leak flag still indicates growth, independently of which rows are reported. This mode also includes `scriptsWithoutScopes` in each snapshot's details so incomplete script coverage is visible.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure dead-closure-variables-total --only '^editor-open.ts' --runs 1
```

Requires a Chromium/Electron or Node.js runtime that emits `scopes`, `scope_context_vars`, and `scope_uses` in heap snapshots. Older runtimes fail with an unsupported-metadata error. Scripts that could not be analyzed are listed in `scriptsWithoutScopes`; empty scope tables can therefore produce partial results. VS Code 1.142.0 ships Electron 43 / Chromium 150, which lacks this metadata. End-to-end validation uses the VS Code application with Electron 46 nightly / Chromium 158.

Bytes are the union of the retained sizes of dead variable values, with overlapping dominator subtrees counted once per closure and once in the overall total. Closures are grouped by generated URL, line, column and name, independently of heap object IDs. Shared retained values are counted once within each function group; different functions can retain the same context, so row totals must not be added together. Functions without snapshot locations use scope identity, or object identity when no scope metadata is available, rather than merging unrelated anonymous functions. These sizes indicate memory impact, not guaranteed reclaimable memory: values may also have other live references. Suspended generators and async functions are treated as live, including variables used by functions they can instantiate.

The context classification is adapted from [Chrome DevTools ContextAnalyzer](https://github.com/ChromeDevTools/devtools-frontend/blob/main/front_end/entrypoints/heap_snapshot_worker/ContextAnalyzer.ts), under its BSD license.

### AccessibilityNodeCount

Counts the nodes in the renderer's accessibility tree using `Accessibility.getFullAXTree`. Nodes marked as ignored are included, because Blink still creates and retains an accessibility object for them. A growing count points at leaked or duplicated UI, such as views, widgets or list rows that stay in the DOM.

The `Accessibility` domain is enabled before the first reading and disabled after the last one. Enabling it makes Blink build and maintain the accessibility tree, so both readings are taken under the same conditions. Only the main frame is counted: iframes such as webviews are not included. Each reading transfers the whole tree, about 200 KB for an idle workbench.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure accessibility-node-count
```

Linux CI collects this measure and publishes `accessibility-node-count.svg` on the main GitHub Pages charts page.

### AdoptedStyleSheetCount

Sums `adoptedStyleSheets.length` over `document` and every `ShadowRoot` in the renderer. `document.styleSheets` (CssStyleSheetCount) does not include adopted sheets, so constructed `CSSStyleSheet`s that keep being adopted and are never removed only show up here. Shadow roots are found with `Runtime.queryObjects`, so closed and detached roots that JavaScript still references are included. A root that nothing in JavaScript references can lose its V8 wrapper to garbage collection and is then not counted. The `adoptedStyleSheets` getters are read from `Document.prototype` and `ShadowRoot.prototype`, so getters overridden on instances or subclasses are not invoked. Temporary inspector references are released after each reading.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure adopted-style-sheet-count
```

Linux CI collects this measure and publishes `adopted-style-sheet-count.svg` on the main GitHub Pages charts page.

### AnimationCount

Counts live Web Animations in the renderer with `document.getAnimations()`: CSS animations, CSS transitions and `element.animate()` animations, including those targeting elements inside shadow trees. Infinite or never-cancelled animations keep their target elements and keyframe effects alive, so a growing count points at animations that are started but never stopped. Reports 0 when the page has no `document` or the API is unavailable.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure animation-count
```

Linux CI collects this measure and publishes `animation-count.svg` on the main GitHub Pages charts page.

### ArrayCount

Measures the total number of arrays.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure array-count --only base
```

### ArrayElementCount

Measures the total number of elements in all arrays.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure array-element-count --only base
```

### AudioContextCount

Counts live `AudioContext` and `OfflineAudioContext` instances whose `state` is not `closed`, by querying objects that inherit from `BaseAudioContext.prototype`. An audio context keeps its audio rendering thread and operating-system audio resources until `close()` is called, so an open context that outlives its UI is a costly leak even when the JavaScript object is small. A running `AudioContext` stays alive even after the last JavaScript reference is dropped, so only `close()` ends it. Closed contexts are not counted: they have already released those resources, and any remaining JavaScript references show up in the general heap measures. The state is read with the native `BaseAudioContext.prototype` getter, so application-defined getters never run. Prototype objects are skipped, and the measure reports `0` when `BaseAudioContext` is not available. Temporary inspector references are released after each reading.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure audio-context-count
```

Linux CI collects this measure and publishes `audio-context-count.svg` on the main GitHub Pages charts page.

### BroadcastChannelCount

Counts live `BroadcastChannel` instances in the inspected browser, Node or worker realm. An unclosed `BroadcastChannel` stays registered with its channel and keeps its listeners alive, so a growing count usually means a missing `close()`. Prototype objects and non-instances are skipped, and temporary inspector references are released after each reading.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure broadcast-channel-count
```

Linux CI collects this measure and publishes `broadcast-channel-count.svg` on the main GitHub Pages charts page.

### ClassCount

Measures the total number of classes.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure class-count --only base
```

### CompiledCodeSize

Measures V8 compiled-code bytes from before and after heap snapshots. Results include the exact total, attributed/shared/unattributed buckets, and rankings by function size and growth.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure compiled-code-size --only base
```

### CompositorLayerCount

Counts Chromium compositor layers of the page that draw content, using the DevTools `LayerTree` domain. Each reading re-enables `LayerTree` and takes the latest `layerTreeDidChange` event. Only visible layers with `drawsContent` are counted, because those are the layers that get GPU backing stores; structural layers such as clips and scroll containers are ignored. Leaked `will-change` or transformed elements, videos and canvases keep their layers alive and cost GPU memory that does not show in the JavaScript heap. When no event arrives within a few seconds (for example with software compositing), the last seen value or 0 is reported.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure compositor-layer-count
```

Linux CI collects this measure and publishes `compositor-layer-count.svg` on the main GitHub Pages charts page.

### ConcatenatedErrorStringCount

Measures V8 concatenated-string nodes whose bounded prefix is an `Error`-style
stack trace. The result includes before/after matching counts and diagnostic
totals for all concatenated strings; stack contents are not written to the
result.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure concatenated-error-string-count --only base
```

### ConcatenatedStrings

Measures V8 concatenated-string nodes and reconstructs their values when the
heap snapshot contains enough rope data. The before/after data is an array of
strings, with V8's node name used when a value cannot be reconstructed.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure concatenated-strings --only base
```

### CpuPerformanceCounters

Measures CPU instructions, cycles, task-clock time, context switches, and page
faults for the inspected process.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure cpu-performance-counters --only base
```

CI also runs this measure on `ubuntu-24.04-arm`, once per scenario with a fresh VS Code instance for each test. A `perf stat` probe first verifies that the runner exposes a positive hardware instruction count; ARM64 alone does not guarantee access to hardware counters. The job installs the kernel's perf tools and enables process-level perf access. If counters are unavailable, the job fails explicitly and preserves the reason in the results artifact and report.

`npm run build-charts` generates a separate **instruction-count/index.html** report inside `.vscode-charts`, linked from the main charts page. Its chart ranks all measured tests by instructions, highest first, and its table links to each test's detailed instruction/cycle chart. Unavailable counters are excluded from the ranking and shown as unavailable instead of zero.

The counts cover user-space CPU work in the inspected process during the scenario, excluding application startup. They are informational (`isLeak: false`): cumulative instruction counts naturally increase as work executes. Background activity, scenario duration, architecture, and `--runs` affect the totals, so compare results collected with the same settings.

### Linux kernel allocation profiling

`--measure linux-allocinfo` compares system-wide kernel memory by source file, line, optional module and function. It requires [kernel allocation profiling](https://docs.kernel.org/mm/allocation-profiling.html) with `CONFIG_MEM_ALLOC_PROFILING`, `vm.mem_profiling=1` and read access to `/proc/allocinfo`. The measure checks the setting at each snapshot and leaves it unchanged.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-allocinfo --only base --workers 1
```

The report ranks changed sites by byte delta and includes before and after byte and call counts. For sites marked `accurate: false`, use the deltas because the absolute counters are unreliable. Growth of at least 64 KiB at any one site flags a suspected leak. Kernel caches and unrelated workloads can cause growth. Repeat the measurement on a quiet system to check whether growth persists.

### Linux allocation stacks (BCC)

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-allocation-stacks --only base
```

Requires Linux, BCC's `memleak-bpfcc` executable (or `BCC_MEMLEAK_PATH` pointing to the BCC `memleak` script), matching kernel support/headers, and privileges to load BPF programs and attach probes. The measure does not invoke sudo. Missing tools, failed probes, malformed output, and startup timeouts fail explicitly.

By default this traces **system-wide kernel allocations**. Set `BCC_MEMLEAK_PID=root` to trace the application's root process, or set it to a positive PID to investigate a specific native process. Userspace mode follows the selected process's supported allocator functions; it does not automatically trace its children or every userspace heap. Internal Chromium/V8 allocators, direct system calls, and unresolved stacks can limit coverage. Kernel mode observes unrelated machine activity too.

The collector starts before the scenario and remains attached through the final report. It uses one-second reporting, a 500 ms allocation-age filter, and the top 100 outstanding stacks. Startup waits for a complete baseline report. Stop waits for a complete post-scenario report, adding roughly two reporting intervals, then terminates the collector; cleanup also handles failed scenarios. Raw baseline/final reports and stderr diagnostics are retained. Output above 64 MiB fails rather than silently dropping data.

This diagnostic measure always returns `isLeak: false`: outstanding allocations can still be live, and top-100 reports are not complete allocation totals. Per-stack deltas are provided only when a stack exists in both reports; an absent stack is unknown, not zero. Compare repeated scenarios and investigate stacks whose retained bytes keep growing. Allocations predating attachment cannot be reconstructed.

### LinuxProcessTreeResources

On Linux, measures CPU activity and aggregate proportional memory for the Electron main process and its descendants during the scenario. CPU data comes from inherited `perf stat` counters. Memory data comes from the sum of `/proc/<pid>/smaps_rollup` PSS sampled every 250 ms, so `sampledPeakPssMiB` can miss shorter spikes. The result is informational and never reports a leak.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-process-tree-resources --only base
```

### LinuxProcessTreeResourcesFromStart

Measures the same process-tree resources from Electron launch through scenario completion. Use `--startup-runs` to restart Electron and aggregate every numeric metric across independent samples.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-process-tree-resources-from-start --startup-runs 5 --only base
```

Both measures run collection and parsing in a dedicated Linux process-tree worker. The caller starts it with the process-tree root PID, receives the parsed result when stopping it, and disposes the worker immediately after measurement. They require Linux, `perf`, access to the requested perf events, and readable `smaps_rollup` files. Missing facilities or permissions fail the measure instead of producing zero-valued counters. GNU `time` is intentionally not used because its maximum RSS is not the simultaneous sum of Electron's processes.

### WindowsHandles

On Windows, captures the `HandleCount` of the root VS Code process and all of its descendants before and after each measured e2e scenario. This follows the process tree, so unrelated processes are excluded. A positive total handle delta is reported as a potential leak by default; set `WINDOWS_HANDLES_LEAK_THRESHOLD` to require a larger increase.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure windows-handles --only base
```

The result includes the total before/after counts, total delta, and per-process handle deltas. It uses Windows `Win32_Process.HandleCount`, which corresponds to Task Manager's Handles column; it does not identify which individual kernel objects were leaked.

### Poolmon

On Windows, captures PoolMon before and after each measured e2e scenario and compares pool-tag byte growth. It also captures `tasklist` memory for a best-effort view of process working-set growth; PoolMon itself attributes kernel pool allocations to tags and drivers, not processes.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure poolmon --only base
```

The measure fails on non-Windows systems or when `poolmon.exe` cannot be found. Set `POOLMON_PATH` to override discovery and `POOLTAG_PATH` to provide the WDK `pooltag.txt` mapping file. Set `POOLMON_LEAK_THRESHOLD_BYTES` to change the default 64 KiB growth threshold used for `isLeak`.

### DetachedDomNodeCount

Measures the total number of detached dom nodes.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure detached-dom-node-count --only base
```

### DomCounters

Measures dom nodes, jsEventListeners and documents.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure dom-counters --only base
```

### DomNodeCount

Measures the total number of dom nodes.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure dom-node-count --only base
```

### DuplicatedStrings

Measures flat string values represented by more than one V8 heap node. Each
duplicated value occurs once in the before/after string arrays.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure duplicated-strings --only base
```

### EditContextCount

Measures the total number of edit context.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure edit-context-count --only base
```

### EventListenerCount

Measures the total number of event listeners.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure event-listener-count --only base
```

### EventListeners

Measures the event listeners.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure event-listeners --only base
```

### Event latency

Measures slow (16 ms or more) trusted input events in the workbench, split into input delay, handler time and time to next paint. See [the event-latency measure](packages/docs/site/measures/event-latency.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure event-latency --only ^performance-type.ts --run-skipped-tests-anyway
```

### Event loop delay

See [the event-loop-delay measure](packages/docs/site/measures/event-loop-delay.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure-node --measure event-loop-delay --only base
npm run build-charts
```

### FinalizationRegistryCount

Measures the total number of live `FinalizationRegistry` instances.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure finalization-registry-count --only base
```

### FontFaceCount

Counts live `FontFace` instances in the inspected renderer or worker with `Runtime.queryObjects`, whether or not they were added to `document.fonts`. `document.fonts.size` alone misses faces that were created but never added, or that were removed from the set while still being referenced. Reports 0 when `FontFace` is not available in the realm. Temporary inspector references are released after each reading.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure font-face-count
```

Linux CI collects this measure and publishes `font-face-count.svg` on the main GitHub Pages charts page.

### FunctionCount

Measures the total number of functions.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure function-count --only base
```

### GC counts

CI collects `gc-statistics` once per scenario with a fresh VS Code instance. `npm run build-charts` generates `minor-gc-count.svg` and `major-gc-count.svg` on the main charts page, showing captured collection events per scenario in filename order. Missing or invalid counts and traces reporting data loss are omitted; complete traces with no collection events contribute zero.

Only collections captured during the scenario are counted. The final forced garbage collection runs after tracing stops and is excluded. Counts describe collection activity, rather than a leak verdict, and depend on the workload, heap state and runtime version.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure gc-statistics --runs 1 --restart-between --only base
npm run build-charts
```

### GlobalLexicalScopeNames

Measures global variables / global lexical scope names.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure global-lexical-scope-names --only base
```

### GlobalPropertyDifference

Reports own string-named properties added to `globalThis` during the measured scenario. Global lexical bindings are covered separately by `global-lexical-scope-names`.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure global-property-difference --only base
```

### HeapUsage

Measures heap usage.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure heap-usage --only base
```

Besides the formatted `usedBefore`, `usedAfter`, `totalBefore` and `totalAfter` values, the result has a `bytes` object. It holds numeric `before`, `after` and `delta` values for `usedSize`, `totalSize`, `embedderHeapUsedSize` (the Blink/Oilpan heap in renderers), `backingStorageSize` (ArrayBuffer and external string storage) and `unusedCommittedBytes` (`totalSize - usedSize`). A value is `null` when the runtime does not report it. `isLeak` still compares the formatted strings, so check `bytes.usedSize.delta` for the numeric change.

On Node.js targets, for example with `--inspect-extensions`, `node.before` and `node.after` hold selected `v8.getHeapStatistics()` fields, including `number_of_detached_contexts` and `malloced_memory`, plus per-space `v8.getHeapSpaceStatistics()` sizes. `peak_malloced_memory` is a lifetime peak of the process, not a peak for the measured interval. `node` is `null` for renderer targets and whenever these statistics are unavailable.

### IdleCallbackCount

Wraps `requestIdleCallback` and `cancelIdleCallback` in the renderer during a test and reports how many idle callbacks were requested, completed and cancelled, plus how many are still pending. Before reading, the measure waits for one idle period so callbacks that are only waiting for the next idle period can run. A callback that keeps rescheduling itself and is never cancelled stays pending and is reported as a leak. The original functions are restored after each run.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure idle-callback-count --only base
```

Linux CI collects this measure and publishes `idle-callback-count.svg` on the main GitHub Pages charts page.

### InstanceCounts

Measures the number of instances of each class.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure instance-counts --only base
```

### IntersectionObserverCount

Measures the number of intersection observers.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure intersection-observer-count --only base
```

### Long renderer tasks

See [the long-renderer-tasks measure](packages/docs/site/measures/long-renderer-tasks.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure long-renderer-tasks --only base
npm run build-charts
```

### MapSize

Measures the total number of elements in all Maps.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure map-size --only base
```

### MediaQueryListCount

Measures the total number of MediaQueryLists.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure media-query-list-count --only base
```

### Module loading

See [the module-loading measure](packages/docs/site/measures/module-loading.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure-node --measure module-loading --only base
```

### Module resolution lookups

See [the module-resolution-lookups measure](packages/docs/site/measures/module-resolution-lookups.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure-node --measure module-resolution-lookups --only base
```

### Module resolution

See [the module-resolution measure](packages/docs/site/measures/module-resolution.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure-node --measure module-resolution --only base
npm run build-charts
```

### MutationObserverCount

Measures the total number of MutationObservers.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure mutation-observer-count --only base
```

### NamedFunctionCount

Measures the count of each function.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure named-function-count --only base
```

### NamedFunctionDifference

Measures the difference in counts of each function.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure named-function-difference --only base
```

### PendingPromiseCount

Measures live promises whose state is pending, excluding fulfilled and rejected promises. CI collects before/after counts for each scenario. `npm run build-charts` generates `pending-promise-count.svg` on the main charts page, showing the after count in scenario order.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure pending-promise-count --only base
npm run build-charts
```

### PromiseCount

Measures the total number of Promises.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure promise-count --only base
```

### RegexCount

Measures the total number of Regex instances.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure regex-count --only base
```

### RequireCacheCount

Counts the entries in Node's CommonJS module cache (`Module._cache`, the same object as `require.cache`) of a Node.js target such as the main process or the extension host. The cache is reached through `process.getBuiltinModule('module')`, falling back to `process.mainModule` and the inspector command line API `require`; the measure reports 0 when none of them is available. Growth across runs means modules are being loaded or re-registered repeatedly, for example by cache-busting re-requires. Only the CommonJS cache is covered, not the ESM loader cache.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure require-cache-count --measure-node --only base
```

Linux CI collects this measure for the Electron main process (`--measure-node`) and publishes `node/require-cache-count.svg` on the GitHub Pages Node charts page.

### ResizeObserverCount

Measures the total number of ResizeObservers.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure resize-observer-count --only base
```

### Script compilation evaluation

See [the script-compilation-evaluation measure](docs/measures/script-compilation-evaluation.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure script-compilation-evaluation --only base
npm run build-charts
```

### SetSize

Measures the total number of elements in all Sets.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure set-size --only base
```

### SetTimeout

Measures the total number of Timeouts.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure set-timeout --only base
```

### Synchronous dom read count with stack traces

See [the synchronous-dom-read-count-with-stack-traces measure](packages/docs/site/measures/synchronous-dom-read-count-with-stack-traces.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure synchronous-dom-read-count-with-stack-traces --only base
```

### Synchronous file system

See [the synchronous-file-system measure](packages/docs/site/measures/synchronous-file-system.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure-node --measure synchronous-file-system --only base
npm run build-charts
```

### TrackedTimeouts

Measures active timeouts using workbench instrumentation installed at application startup.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --runs 1 --measure-after --measure tracked-timeouts --timeout-between 5000 --only base
```

### TrackedAllocationLeaks

Reports allocation sites that retain instances after forced garbage collection. Results are informational potential leak candidates.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure tracked-allocation-leaks --only editor-open
```

### TrackedAllocationPerformance

Correlates allocation churn with sampled JavaScript CPU self-time by source file. The CPU percentage describes the source file, not the cost of allocation itself.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure tracked-allocation-performance --only editor-type-many-characters
```

### V8TurbofanStats

Measures V8 TurboFan optimization and deoptimization activity.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure v8-turbofan-stats --only base
```

### WeakMapCount

Measures the total number of WeakMaps.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure weak-map-count --only base
```

### WeakSetCount

Measures the total number of WeakSets.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure weak-set-count --only base
```

### WebSocketCount

Measures the number of live `WebSocket` instances that are not closed (`readyState` other than `CLOSED`) in the inspected page, Node.js process, or worker. Sockets that are still connecting, open, or closing count; closed sockets do not, because a closed socket no longer holds a connection, and a retained closed object shows up in the instance-count measures instead. The native `readyState` getter is used, so application-defined getters never run; prototypes and other non-socket objects are skipped. Targets without a global `WebSocket` (Node.js before 22) report `0`. Temporary inspector references are released after each reading. A rising count after repeated scenarios points to sockets that are opened but never closed.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure web-socket-count --only base
```

Linux CI collects this measure and publishes `web-socket-count.svg` on the main GitHub Pages charts page.

### WindowCount

Measures the total number of Windows.

```sh
node packages/cli/bin/test.js --cwd packages/e2e  --check-leaks --measure-after --measure window-count --only base
```

## Project Structure

- packages/charts: Visualizations for test output
- packages/cli: Command Line Interface, similar to jest
- packages/devtools-protocol: Functionality related to Chrome Devtools Protocol
- packages/e2e: The e2e test scenarios
- packages/file-watcher-worker: Watch files for changes
- packages/injected-code: Code injected to the page for e2e tests
- packages/memory-leak-finder: Library for finding memory leaks
- packages/memory-leak-worker: Process for finding memory leaks (uses the library from above)
- packages/page-object: Page Object Model to simplify e2e tests
- packages/source-map-worker: Functions for querying original positions and function names using source maps
- packages/test-coordinator: Determines which tests to run, launches VSCode, file-watcher-worker, test-worker, memory-leak-worker, video-recording-worker
- packages/test-worker: Runs tests
- packages/visualizations: Interactive source-mapped memory visualizations
- packages/test-worker-commands: Functions used by test-worker
- packages/video-recording-worker: Record screencasts of the tests

## How does it work

Before and after a test is executed, all event listeners are queried using Chrome Devtools Protocol `Runtime.queryObjects({ prototypeId: "EventTarget.prototype" })` and `DomDebugger.getEventListeners`.

We get an array of event listeners `before` and `after`, for example

```jsonc
// before
[
  {
    "type": "focusin",
    "description": "()=>this.j()",
    "objectId": "524841679309534768.4.2930",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:148:37007)",
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map",
    ],
  },
]
```

and

```jsonc
// after
[
  {
    "type": "focusin",
    "description": "()=>this.j()",
    "objectId": "524841679309534768.4.2930",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:148:37007)",
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map",
    ],
  },
  {
    "type": "keydown",
    "description": "N=>{new P.$qO(N).equals(2)&&N.preventDefault()}",
    "objectId": "3680313440875909344.4.4572",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:244:39878)",
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map",
    ],
    "originalStack": ["/src/vs/base/browser/ui/menu/menu.ts:122:58"],
  },
]
```

The `before` and `after` arrays are compared to see which event listeners have been added. In the example above, there is one keydown listener more in the `after` array which is not in the `before` array.

The tests are structured in a way one would be expect that the number of event listeners before and after the test are equal. For example, when opening and closing the menu, one would expect the number of event listeners stays equal. This is the menu toggle test:

```js
// title-bar-menu-toggle.js
export const run = async ({ TitleBar }) => {
  await TitleBar.showMenuFile()
  await TitleBar.hideMenuFile()
}
```

Every time the test was executed, event listeners increased by one keydown listener in `/src/vs/base/browser/ui/menu/menu.ts:122:58`, which indicates a memory leak and in this case was precisely the location of the memory leak.

In other cases, the output for memory leaks might not be quite as clear, but maybe still helpful. This is the output for the notebook-open test (opening and closing a notebook):

```json
[
  {
    "type": "contextmenu",
    "description": "n=>{t.$_O.stop(n,!0)}",
    "objectId": "2723967474668247540.4.13637",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:244:18357)"
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map"
    ],
    "count": 1,
    "originalStack": ["/src/vs/base/browser/ui/actionbar/actionbar.ts:370:117"]
  },
  {
    "type": "-monaco-gesturetap",
    "description": "r=>this.onClick(r,!0)",
    "objectId": "2723967474668247540.4.13695",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:244:10198)"
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map"
    ],
    "count": 1,
    "originalStack": ["/src/vs/base/browser/ui/actionbar/actionViewItems.ts:121:68"]
  },
  {
    "type": "mousedown",
    "description": "r=>{c||I.$_O.stop(r,!0),this._action.enabled&&r.button===0&&o.classList.add(\"active\")}",
    "objectId": "2723967474668247540.4.13697",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:244:10258)"
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map"
    ],
    "count": 1,
    "originalStack": ["/src/vs/base/browser/ui/actionbar/actionViewItems.ts:123:70"]
  },
  {
    "type": "click",
    "description": "r=>{I.$_O.stop(r,!0),this.m&&this.m.isMenu||this.onClick(r)}",
    "objectId": "2723967474668247540.4.13699",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:244:10475)"
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map"
    ],
    "count": 1,
    "originalStack": ["/src/vs/base/browser/ui/actionbar/actionViewItems.ts:145:65"]
  },
  {
    "type": "dblclick",
    "description": "r=>{I.$_O.stop(r,!0)}",
    "objectId": "2723967474668247540.4.13701",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:244:10572)"
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map"
    ],
    "count": 1,
    "originalStack": ["/src/vs/base/browser/ui/actionbar/actionViewItems.ts:154:68"]
  },
  {
    "type": "mouseout",
    "description": "n=>{I.$_O.stop(n),o.classList.remove(\"active\")}",
    "objectId": "2723967474668247540.4.13705",
    "stack": [
      "listener (file:///home/simon/.cache/repos/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.83.1/resources/app/out/vs/workbench/workbench.desktop.main.js:244:10662)"
    ],
    "sourceMaps": [
      "https://ticino.blob.core.windows.net/sourcemaps/f1b07bd25dfad64b0167beb15359ae573aecd2cc/core/vs/workbench/workbench.desktop.main.js.map"
    ],
    "count": 2,
    "originalStack": ["/src/vs/base/browser/ui/actionbar/actionViewItems.ts:159:56"]
  }
]
```

It seems there is memory leak when opening and closing a notebook. But just looking at the output, it's difficult to say much more. It's not clear where exactly the memory leak is and one might need to look more closely at the `actionbar.ts` and `actionViewItems.ts` code.

## Memory Leaks

| Component            | Issue                                             | Status |
| -------------------- | ------------------------------------------------- | ------ |
| Menu                 | https://github.com/microsoft/vscode/issues/195580 | Fixed  |
| Dropdown             | https://github.com/microsoft/vscode/issues/197767 | Fixed  |
| MenuBar              | https://github.com/microsoft/vscode/issues/198051 | Fixed  |
| DefaultWorkerFactory | https://github.com/microsoft/vscode/issues/198709 | Fixed  |
| ExtensionList        | https://github.com/microsoft/vscode/issues/198709 | Fixed  |
| SimpleFindWidget     | https://github.com/microsoft/vscode/issues/199043 | Fixed  |
| ColorPickerWidget    | https://github.com/microsoft/vscode/issues/199814 | Fixed  |
| DiffEditor           | https://github.com/microsoft/vscode/issues/200381 | Fixed  |
| QuickPick            | https://github.com/microsoft/vscode/issues/201320 | Fixed  |
| Terminal             | https://github.com/xtermjs/xterm.js/issues/4935   | Fixed  |
| KeyBindingsEditor    | https://github.com/microsoft/vscode/issues/202455 | Fixed  |
| NotebookEditorWidget | https://github.com/microsoft/vscode/issues/204756 | Fixed  |
| SettingsEditor2      | https://github.com/microsoft/vscode/pull/216763   | Fixed  |
| SettingEnumRenderer  | https://github.com/microsoft/vscode/pull/216855   | Fixed  |
| GettingStarted       | https://github.com/microsoft/vscode/issues/216858 | Fixed  |
| ExtensionTabs        | https://github.com/microsoft/vscode/pull/219726   | Fixed  |
| Output               | https://github.com/microsoft/vscode/pull/221605   | Fixed  |
| StickyScroll         | https://github.com/microsoft/vscode/pull/221622   | Fixed  |
| SelectBox            | https://github.com/microsoft/vscode/pull/221507   | Fixed  |
| DebugView            | https://github.com/microsoft/vscode/pull/225334   | Fixed  |
| SettingsIndicators   | https://github.com/microsoft/vscode/pull/236417   | Fixed  |

## Credits

This project is based on the [jest cli](https://github.com/jestjs/jest), [playwright](https://github.com/microsoft/playwright/) and [fuite](https://github.com/nolanlawson/fuite).

### Linux kernel memory leak detector

`--measure linux-kmemleak` requires a Linux test kernel with [kmemleak](https://docs.kernel.org/dev-tools/kmemleak.html) enabled (`CONFIG_DEBUG_KMEMLEAK`), debugfs mounted and read/write access to `/sys/kernel/debug/kmemleak`. Use a quiet test VM with one worker. Scans are system-wide and can be expensive.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-kmemleak --only base --workers 1
```

Each snapshot requests two scans about five seconds apart to allow for object age and checksum checks. The measure leaves existing reports and automatic scan settings intact. It flags newly reported unreferenced objects and lists their sizes, tasks and allocation stacks. Object addresses and hex dumps are omitted. Missing access or failed scans fail the measurement.

Treat findings as leads. Reports may reflect unrelated activity or delayed detection of older allocations. Reachable objects can escape detection, and some kernels require more consecutive scans.

### Linux slab memory

`--measure linux-slab-memory` snapshots `/proc/slabinfo` before and after the scenario. This Linux-only measure reports system-wide kernel slab caches, including active object counts, active bytes, and reserved object capacity. It retains both raw snapshots and reports added and removed caches. Reading this file commonly requires elevated privileges; permission errors fail the measurement rather than reporting zero usage.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-slab-memory --only base
```

A cache growing by at least 64 KiB of active objects sets the suspected-leak signal. Repeat a warmed-up scenario to distinguish sustained growth from cache population and unrelated machine activity. This is not per-process attribution or a complete kernel-memory census. Capacity bytes count object slots, excluding slab metadata and padding; they are not total allocated slab pages.

### Linux process memory

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-process-memory --only base
```

This Linux-only measure snapshots `/proc/<pid>/smaps_rollup` for the root application and its current descendants. It records PSS, RSS, private bytes (including private huge pages), and proportional swap usage. PSS apportions shared resident pages instead of counting them fully in each process. PID plus kernel start time distinguishes restarted processes; comparisons include started and exited processes and preserve both snapshots.

At least 64 KiB PSS growth in any process signals a suspected leak. Caching, allocator retention, and changes in page sharing can also change PSS. Compare repeated warmed-up scenarios. These are resident-memory snapshots, not an allocation census: growth within existing resident arenas may be invisible. Processes that exit between snapshots, or descendants reparented outside the tree, may be missed.

Reading smaps requires procfs access to the application processes. An unreadable descendant is recorded as a snapshot error and suppresses automatic leak classification; the summary marks the result incomplete. Failure to read the root process fails the measure. Kernel slab memory is outside this measure's scope.

### Linux process I/O

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-process-io --only ^base.ts
```

This Linux-only measure reads `/proc/<pid>/io` for the root application and its current descendants before and after the scenario, and reports per-process deltas of syscall-level bytes (`rchar`/`wchar`, including pipes and sockets) and storage-level bytes (`readBytes`/`writeBytes`). The two layers describe the same I/O and must not be added together. Processes are matched by PID plus start time; tree totals cover processes running in both snapshots, and any started, exited, or unreadable process marks the result incomplete. The kernel adds the counters of a reaped child to its parent, so short-lived commands show up in their parent's delta (for example the terminal shell). The main process's syscall bytes can include the harness's DevTools traffic. The measure is a diagnostic (`isLeak: false`); see the [guide](packages/docs/site/measures/linux-process-io.md) for field semantics.

### Linux process limits

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-process-limits --only explorer-expand-and-collapse
```

This Linux-only measure tracks resources that can be exhausted without resident-memory growth: threads, inotify watches and instances, and virtual address space. See the [measure guide](packages/docs/site/measures/linux-process-limits.md) for fields and limitations. It always reports `isLeak: false`.

### Linux cgroup memory

`--measure linux-cgroup-memory` reads cgroup v2 `memory.current`, `memory.stat`, and optional `memory.swap.current`. It measures charged memory across the application's cgroup and descendant cgroups, including anonymous memory, file cache, and accounted kernel memory. Fields in `memory.stat` retain their kernel-defined units: some are bytes and others are event counts, and overlapping categories must not be summed.

Set `LINUX_CGROUP_PATH` to an **existing empty cgroup v2 directory** with the memory controller enabled and permission to write `cgroup.procs` and migrate processes from the launching cgroup (including the required common-ancestor permissions). Provision this through your machine's cgroup delegation/systemd setup; the harness does not change controllers, limits, or ownership. Use a separate directory for each concurrent application launch.

```sh
LINUX_CGROUP_PATH=/sys/fs/cgroup/my-delegated-group/vscode \
  node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure linux-cgroup-memory --only base --workers 1
```

When this variable is set, the Electron launcher joins that cgroup before executing the application, so descendants inherit membership and startup allocations are charged there. The harness itself stays outside. The caller owns the directory's lifecycle and must ensure it is empty before reuse. The measure verifies application membership and cgroup identity; missing counters or permissions fail explicitly. This requires the normal local Electron launcher, not an externally launched browser.

Results retain before/after counters and their deltas. At least 64 KiB growth in `memory.current` signals a suspected leak; repeat warmed-up scenarios to distinguish retention from cache population. Accounting is not an individual-allocation trace or complete GPU-memory census. Shared-memory charging follows cgroup ownership rather than PSS, swap is separate, and kernel counters are read sequentially rather than atomically.

### Peak memory high-water

```sh
node packages/cli/bin/test.js --cwd packages/e2e --measure-after --measure peak-memory-high-water --only base
```

This Linux-only measure resets each application process's kernel RSS high-water mark at start and reads it at stop, so short spikes between the boundaries are not missed. With `LINUX_CGROUP_PATH` it also reports the cgroup `memory.peak` since start. See [the peak-memory-high-water measure](packages/docs/site/measures/peak-memory-high-water.md) for result fields and limitations.

## Forced layout count

See [the forced-layout-count measure](packages/docs/site/measures/forced-layout-count.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure forced-layout-count --only base
npm run build-charts
```

## Synchronous dom read count

See [the synchronous-dom-read-count measure](packages/docs/site/measures/synchronous-dom-read-count.md) for coverage, result fields, and limitations.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure synchronous-dom-read-count --only base
npm run build-charts
```

### Estimated allocation bytes

Use [`--measure trackedAllocationBytes`](packages/docs/site/measures/tracked-allocation-bytes.md) to compare estimated bytes allocated at instrumented sites, including computed strings/numbers. Results include per-site counts, estimated bytes and unknown-size counts; see the documented size model and coverage limits.

## Agents window e2e tests

Run the native VS Code Agents window suite with the default VS Code build.

```sh
npm run e2e:agents
```

Use `--vscode-path /path/to/vscode/scripts/code.sh` to test a local build that supports `--agents`.
On Linux without a desktop display, prefix the command with `xvfb-run -a`.
Use `--only agents-window-send-message` to select a scenario, or `--runs 5`
to repeat it. Whole-suite runs skip regressions pinned to a different build.
See the [Agents scenarios README](packages/agents-e2e/README.md) for the pinned commands.
The suite covers startup with only one Agents window, new chat
and draft input, sending a message and a follow-up, reopening a saved chat,
and deleting active and inactive chats. Each completed chat is deleted so
repeated memory measurements do not accumulate conversation history.

`--launch-agent-window` launches the Agents window directly, using VS Code's
native `--agents` argument and the harness's test profile and extensions.
Without this flag, the normal workbench launches as before. It is VS Code only.
The Agents scenarios live in `packages/agents-e2e`, separately from the regular
workbench suite.

When combined with `--use-proxy-mock`, Agents launches use a loopback HTTP mock
for model discovery and streaming replies through the real agent host and
Copilot SDK. The mock advertises one test model and replies with
`Hello from the mocked Agents window.` No sign-in, API key, or captured network
data is required. VS Code's smoke-test driver is enabled for its fake-token
authentication hook; this also automatically confirms deletion dialogs. SDK state stays inside the test profile, mock settings are
restored at shutdown, and the existing replay proxy blocks unmatched external
requests. Omitting `--use-proxy-mock` keeps the native Agents backend; the bundled
suite expects mocked replies.

### CSS selector stats in CI

Main-branch CI measures CSS selector matching across the E2E scenarios on Linux,
with one run and a fresh VS Code instance per scenario. The Pages report at
[`/css-selector-stats/`](https://simonsiefke.github.io/vscode-memory-leak-finder/css-selector-stats/)
provides a scenario picker, text filtering, and sortable selector time, match attempts,
and match count columns. All selectors are retained; the table shows the top 1,000
after filtering and sorting. Identical selector text is combined across stylesheets.
These are total matching costs during each scenario, excluding application startup;
selector tracing adds overhead. Empty traces are shown explicitly.

Run locally with `node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure-after --measure css-selector-stats --runs 1 --restart-between --run-skipped-tests-anyway`,
then `npm run build-charts`. The page is written to `.vscode-charts/css-selector-stats/index.html`.

### Empty Set Count

Counts live `Set` instances with no entries in the inspected JavaScript realm. The native size accessor avoids invoking application-defined `size` getters. Temporary inspector references are released after each reading.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure empty-set-count
```

Linux CI collects this measure and publishes `empty-set-count.svg` on the main GitHub Pages charts page.

### Active Timeout Count

Counts outstanding renderer timeouts from the start of workbench instrumentation. Both timer clear APIs remove either kind of handle; fired timeouts are removed while intervals remain active until cleared. The measure automatically prepares an instrumented VS Code copy and does not modify the installed build. Timers created before the workbench starts and timers in other realms are outside this measure.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure active-timeout-count
```

Linux CI collects this measure and publishes `active-timeout-count.svg` on the main GitHub Pages charts page.

### Active Interval Count

Counts outstanding renderer intervals from the start of workbench instrumentation. Both timer clear APIs remove either kind of handle; fired timeouts are removed while intervals remain active until cleared. The measure automatically prepares an instrumented VS Code copy and does not modify the installed build. Timers created before the workbench starts and timers in other realms are outside this measure.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure active-interval-count
```

Linux CI collects this measure and publishes `active-interval-count.svg` on the main GitHub Pages charts page.

### Empty Map Count

Counts live `Map` instances with no entries in the inspected JavaScript realm. The native size accessor avoids invoking application-defined `size` getters. Temporary inspector references are released after each reading.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --check-leaks --measure empty-map-count
```

Linux CI collects this measure and publishes `empty-map-count.svg` on the main GitHub Pages charts page.
