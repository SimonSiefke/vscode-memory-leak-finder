# Node.js lifecycle scenarios

These 300 scenarios exercise cleanup and error handling in Node.js and V8. To run all 20 matrices with the
[crash measure](README.md#crash-measure) on Node.js 26.14.0, use

```sh
npm run e2e:node -- --only '-lifecycle-matrix/' --measure crash --node-arg=--experimental-stream-iter --node-arg=--experimental-vm-modules
```

For leaks, pick a scenario and use its suggested measure from the table. For example, to count listeners left on a
shared file handle, run

```sh
npm run e2e:node -- --only 'fs-lifecycle-matrix/file-shared-write-streams' --measure event-emitter-listener-growth --group 1
```

Each entry describes one cycle. The runner compares measurements across cycles before teardown.
The source links point to the parts of Node.js and V8 that manage the resources in each group.
Omit flags the measured Node.js version doesn't recognize. Scenarios that need unavailable APIs report `SKIP`.

| Label    | Suggested `--measure`            | What to check after a cycle                                   |
| -------- | -------------------------------- | ------------------------------------------------------------- |
| Heap     | `named-function-count3`          | Surviving instances, closures and, on Linux, open descriptors |
| Memory   | `memory`                         | Growth in heap, external or resident bytes across windows     |
| Events   | `event-emitter-listener-growth`  | Extra listeners on an emitter that survives warmup            |
| Abort    | `abort-signal-listener-count`    | Extra abort listeners on a shared signal                      |
| Context  | `async-local-storage-survivors`  | Request stores that outlive their work                        |
| Holdings | `finalization-registry-holdings` | Bytes kept exclusively by registry holdings                   |
| CJS      | `uncached-module-growth`         | Evicted modules still in a parent's children                  |
| ESM      | `esm-module-growth`              | Extra live source text modules for a fixed set of URLs        |
| Crash    | `crash`                          | Process survival through repeated cycles                      |

## Events and request contexts

Start with the [event iterator queues](https://github.com/nodejs/node/blob/main/lib/events.js),
[diagnostics channel stores](https://github.com/nodejs/node/blob/main/lib/diagnostics_channel.js) and
[performance observer buffers](https://github.com/nodejs/node/blob/main/lib/internal/perf/observe.js).

1. `events-lifecycle-matrix/events-paused-return` (Events) Fill an `events.on` iterator past its high water mark on a shared pausable emitter. Return with unread events, resume the emitter and check its data and error listeners.
2. `events-lifecycle-matrix/events-many-waiters-close` (Abort) Queue several `next()` calls with `longLivedSignal` and two close event names. Emit the second close event and await every reader reaching `done`.
3. `events-lifecycle-matrix/events-once-nested-emit` (Heap) Re-arm a one-shot listener inside itself and emit the same event once more. Check that neither wrapper keeps its request payload on the shared emitter.
4. `events-lifecycle-matrix/events-rejection-after-off` (Context) Start a promise-returning listener on a shared emitter with `captureRejections`. Remove it before rejecting the promise, then await the error handler.
5. `events-lifecycle-matrix/target-abort-during-dispatch` (Heap) Have the first listener abort a controller shared by several later listeners on one EventTarget. Remove the first listener and dispatch again to detect stale callbacks.
6. `events-lifecycle-matrix/diagnostics-rebind-store` (Context) Bind two stores to one channel and publish with `runStores`. Rebind the first with a new transform, publish again and unbind both. Check for contexts held by old transforms.
7. `events-lifecycle-matrix/diagnostics-unsubscribe-in-publish` (Heap) Let the last subscriber unsubscribe itself while handling a message. Publish again with a fresh subscriber, then remove it and check for old subscriber closures.
8. `events-lifecycle-matrix/tracing-callback-error` (Context) Trace a callback API that completes asynchronously with an error. Await the callback and unsubscribe all tracing handlers. Check whether the channel retains the completed request.
9. `events-lifecycle-matrix/observer-disconnect-in-callback` (Heap) Disconnect a mark observer inside its callback after recording another mark. Clear both marks and check for queued observer callbacks holding the first batch.
10. `events-lifecycle-matrix/observer-take-records` (Memory) Record marks with large structured details, call `takeRecords()` before delivery, clear the marks and disconnect. Drop the returned list and check for retained copies.

## Files and directories

See [directory read and close queues](https://github.com/nodejs/node/blob/main/lib/internal/fs/dir.js),
[FileHandle stream listeners](https://github.com/nodejs/node/blob/main/lib/internal/fs/streams.js) and
[watch queues](https://github.com/nodejs/node/blob/main/lib/internal/fs/watchers.js).

11. `fs-lifecycle-matrix/dir-read-queue-close` (Crash) Queue two `Dir.read()` calls with `bufferSize: 1`, then close before either returns. Settle all three operations and reopen the directory.
12. `fs-lifecycle-matrix/dir-recursive-early-return` (Heap) Walk a nested tree with recursive `opendir`. Break at the first deep file while sibling directories remain unread. Check that all directory descriptors close.
13. `fs-lifecycle-matrix/dir-close-in-read-callback` (Heap) Start another read from the first read callback and close from the second. Await the close callback and check for retained request wrappers.
14. `fs-lifecycle-matrix/file-readv-close-twice` (Crash) Start a vectored read, call `FileHandle.close()` twice before awaiting it and settle all operations. Open a second file and verify its contents.
15. `fs-lifecycle-matrix/file-shared-write-streams` (Events) Create successive write streams with `autoClose: false` on one FileHandle. Set `start: 0`, write the same three bytes, await `finish` and count `close` listeners. Run with `--group 1` and bound the wait for `handle.close()` in teardown.
16. `fs-lifecycle-matrix/file-web-byob-eof` (Heap) Use a BYOB reader on `readableWebStream({ autoClose: true })` with a file shorter than the view. Read through EOF, release the lock and verify handle closure.
17. `fs-lifecycle-matrix/file-iterable-write-throws` (Heap) Let an async iterable yield one chunk to `fs.promises.writeFile` and then throw. Await rejection and generator cleanup, remove the partial file and check descriptors.
18. `fs-lifecycle-matrix/file-backed-blob-changed` (Heap) Open a file as a Blob, append to the file, then attempt to read a slice. Handle the change error, drop both Blobs and check for retained file handles.
19. `fs-lifecycle-matrix/watch-queue-overflow` (Abort) Start `fs.promises.watch` with `maxQueue: 0`, `overflow: 'error'` and `longLivedSignal`. Trigger a change, await the overflow rejection and check signal cleanup.
20. `fs-lifecycle-matrix/watch-file-remove-in-callback` (Events) Keep one `watchFile` listener on a file. Add a second that unregisters itself on change. Check the shared StatWatcher after each observed update.

In a standalone check on Node.js 24.22.3, 26.14.0 and 27.0.0-alpha.0.0.0, the shared handle gained one `close`
listener per finished stream. After five streams, `handle.close()` was still pending after 500 ms. With a fresh
handle per stream and the default automatic close behavior, each handle closed and still had one listener.
Use the default heap measure on the same scenario to check whether the finished streams stay reachable.

## Web Streams

See the [byte stream controller and tee implementation](https://github.com/nodejs/node/blob/main/lib/internal/webstreams/readablestream.js)
and [writer state](https://github.com/nodejs/node/blob/main/lib/internal/webstreams/writablestream.js).
BYOB readers let the caller supply the buffer for a read.

21. `web-streams-lifecycle-matrix/byob-release-pending` (Memory) Release a BYOB reader with a pending read. Handle its rejection, acquire a new reader, finish the source and check whether the first buffer survives.
22. `web-streams-lifecycle-matrix/byob-partial-min-cancel` (Memory) Request a minimum of eight bytes, supply only three, then cancel the reader. Await the read and cancellation and check for retained partial buffers.
23. `web-streams-lifecycle-matrix/byob-switch-to-default` (Heap) Enqueue more bytes than a BYOB view holds. Release the reader, drain the remainder with a default reader and check for stale read requests.
24. `web-streams-lifecycle-matrix/byob-close-in-pull` (Crash) Close a byte controller during `pull` with a BYOB request outstanding. Respond with zero bytes and verify that the pending read finishes at EOF.
25. `web-streams-lifecycle-matrix/byte-tee-mixed-readers` (Memory) Use a BYOB reader on one branch and a default reader on the other. Cancel the slower branch, drain its peer and await cancellation before checking copied bytes.
26. `web-streams-lifecycle-matrix/tee-two-cancel-reasons` (Heap) Cancel both branches with separate payload objects. Await both cancellations and verify the source received one combined reason without keeping the reasons in the test.
27. `web-streams-lifecycle-matrix/pipe-abort-during-write` (Context) Pause a destination write behind a promise, abort `pipeTo`, then release the write. Await the pipe rejection and check that both locks and the request context are released.
28. `web-streams-lifecycle-matrix/pipe-shared-source-retry` (Abort) Pipe from a shared source to a rejecting sink with `preventCancel` and `longLivedSignal`. Verify the source unlocks and can supply the next cycle.
29. `web-streams-lifecycle-matrix/writer-release-before-drain` (Memory) Release a writer while its write is backpressured. Handle the old `ready` rejection, complete the write and close through a new writer. Check for retained chunks.
30. `web-streams-lifecycle-matrix/transform-flush-reject` (Heap) Enqueue a final payload in `flush` and then reject. Settle the writer's close and the reader's reads, release both locks and check for retained transform closures.

## Iterable streams

Use `--node-arg=--experimental-stream-iter` where required. See the [stream/iter implementations](https://github.com/nodejs/node/tree/main/lib/internal/streams/iter)
and their [backpressure rules](https://github.com/nodejs/node/blob/main/doc/api/stream_iter.md).

31. `iter-lifecycle-matrix/push-abort-during-end` (Memory) Buffer a chunk with `writeSync`, call `end()` before reading and abort the push stream. Await the rejected end promise and check for buffered bytes.
32. `iter-lifecycle-matrix/push-drop-oldest` (Memory) Fill a small `drop-oldest` budget many times with independent buffers. Drain concurrently with ending the writer. Check that only the newest bytes arrive and discarded buffers are freed.
33. `iter-lifecycle-matrix/broadcast-return-pending` (Context) On a shared broadcast channel, start two reads on a new consumer and return its iterator. Await both reads and check that `consumerCount` returns to baseline.
34. `iter-lifecycle-matrix/broadcast-late-consumer` (Memory) Fail the writer after buffering a batch. Attach a late consumer, read through the failure, detach and dispose the broadcast. Check for retained batches.
35. `iter-lifecycle-matrix/share-slow-consumer` (Heap) Stall a fast consumer by leaving its peer behind on a strict budget. Detach the slow peer, drain the fast one and check that both cursors disappear.
36. `iter-lifecycle-matrix/merge-sibling-error` (Context) Make one source throw while another awaits a gate. After `merge` rejects, release the gate and await the sibling generator's `finally` before checking context survival.
37. `iter-lifecycle-matrix/duplex-crossed-writes` (Crash) Fill both directions of a duplex channel until writes are pending. Abort the duplex channel, settle both writes and verify both readers observe shutdown.
38. `iter-lifecycle-matrix/bytes-limit-exceeded` (Abort) Collect an async generator with `bytes` and `longLivedSignal`. Exceed the limit on the second batch, handle the range error and verify generator cleanup.
39. `iter-lifecycle-matrix/pipe-prevent-fail` (Abort) Throw from a transform with `preventFail`, `preventClose` and `longLivedSignal`. Reuse the writer for a successful pipe and check the signal after both operations.
40. `iter-lifecycle-matrix/classic-writer-queued-abort` (Events) Wrap one shared Writable with `fromWritable`. Set a one-byte high water mark, block the first write and abort a queued write. Release the first write and await drain. Check the underlying stream's listeners.

## Worker messages and atomic waits

See [thread message acknowledgments](https://github.com/nodejs/node/blob/main/lib/internal/worker/messaging.js),
[message transfer](https://github.com/nodejs/node/blob/main/src/node_messaging.cc) and
[V8 async waiters](https://github.com/nodejs/node/blob/main/deps/v8/src/execution/futex-emulation.cc).
Use a separate control port for acknowledgments so a blocked data channel can't hide a missed cleanup.

41. `worker-lifecycle-matrix/thread-message-late-ack` (Context) Pause a worker on a shared flag. Let `postMessageToThread` time out, wake the worker and confirm eventual delivery before checking the sender's store.
42. `worker-lifecycle-matrix/thread-message-handler-throws` (Heap) Make a worker's `workerMessage` listener throw for one message. Await the sender's rejection, send a successful follow-up and check for retained acknowledgment promises.
43. `worker-lifecycle-matrix/port-transfer-with-backlog` (Memory) Queue buffers before transferring the receiving port to a pooled worker. Drain them there, close the port and confirm the byte count before checking memory.
44. `worker-lifecycle-matrix/port-transfer-rollback` (Crash) Try sending a port alongside an uncloneable function. After `DataCloneError`, use the original port for a round trip and close both ends.
45. `worker-lifecycle-matrix/file-handle-worker-return` (Heap) Transfer an open FileHandle to a worker, read from it and transfer it back. Close it in the parent and check descriptor counts across cycles.
46. `worker-lifecycle-matrix/worker-profile-exit` (Crash) Start a CPU profile on a worker, await its normal exit and settle `stop()` on the profile handle. Verify the next worker can start profiling.
47. `worker-lifecycle-matrix/worker-lock-queue-exit` (Heap) Hold a lock in the parent, confirm a worker is queued with `locks.query()`, then terminate it. Release the lock, reacquire it and check the pending queue.
48. `worker-lifecycle-matrix/atomic-partial-notify` (Context) Queue several `Atomics.waitAsync` calls on one shared word. Notify one waiter, then the rest. Await all results and verify a final notify wakes nobody.
49. `worker-lifecycle-matrix/atomic-timeout-reuse` (Memory) Let a finite async wait expire while the host keeps the process alive, then wake a second wait on the same word. Verify exactly one wake and check for accumulating timer or waiter storage.
50. `worker-lifecycle-matrix/atomic-worker-exit` (Crash) Have a worker acknowledge a pending infinite async wait while its control port keeps it alive. Terminate it, notify the same word and verify no waiter remains.

## Module loading and VM graphs

See the [CommonJS loader](https://github.com/nodejs/node/blob/main/lib/internal/modules/cjs/loader.js),
[synchronous hooks](https://github.com/nodejs/node/blob/main/lib/internal/modules/customization_hooks.js) and
[module wrappers](https://github.com/nodejs/node/blob/main/src/module_wrap.cc). Use `--node-arg=--experimental-vm-modules`
when necessary. Keep filenames, module identifiers and source text fixed so cache growth is easier to interpret.

51. `module-lifecycle-matrix/cjs-two-parents` (CJS) Load one child through two cached parents, evict it and remove it from both `children` arrays. Check whether any cached parent still lists the old instance.
52. `module-lifecycle-matrix/cjs-cycle-eviction` (CJS) Load a pair of mutually requiring modules from a stable parent. Evict both and unlink the entry from the parent. Check whether either module remains reachable through a cached parent.
53. `module-lifecycle-matrix/cjs-throw-after-child` (CJS) Have a plugin require a helper and then throw during initialization. Leave the helper cached and check that the host's `children` array loses each failed plugin.
54. `module-lifecycle-matrix/cjs-hook-middle-removal` (Heap) Register three resolve hooks, deregister the middle one and resolve a fixture. Verify the call order, deregister the others and count captured plugin objects.
55. `module-lifecycle-matrix/cjs-load-hook-fallback` (Context) Have a load hook delegate to the next hook and then reject the returned source by throwing. Deregister it, retry the same require successfully and clean up cache and parent links.
56. `module-lifecycle-matrix/vm-diamond-graph` (ESM) Use `linkRequests` to link two branches to a single leaf. Instantiate and evaluate the root, verify one leaf evaluation and release all four module wrappers.
57. `module-lifecycle-matrix/vm-missing-export` (ESM) Link a module to a valid dependency missing a requested export. Catch the instantiation error, release both wrappers and check for surviving partially linked graphs.
58. `module-lifecycle-matrix/vm-async-dependency-reject` (ESM) Link two roots to a shared dependency that rejects during top-level await. Await both evaluation failures, drop the errors and check whether the shared dependency survives.
59. `module-lifecycle-matrix/vm-import-meta-throws` (Heap) Attach a host payload to `import.meta` and throw from `initializeImportMeta`. Handle the evaluation rejection and check for retained host objects after dropping the module.
60. `module-lifecycle-matrix/vm-synthetic-export-replace` (Heap) Keep a linked synthetic module and its importer alive. Replace one exported payload via `setExport`, read it through the importer and check that only the newest value survives.

## SQLite statements and virtual tables

See [Node's SQLite bindings](https://github.com/nodejs/node/blob/main/src/node_sqlite.cc), especially the cursor,
statement and backup cleanup paths. Use a shared in-memory database with a fixed number of rows unless the case needs a file.

61. `sqlite-lifecycle-matrix/sqlite-vtab-limit` (Heap) Register a `createModule` row generator that owns a payload. Query with `LIMIT 1`, verify the generator's `finally` runs and check for retained cursor objects.
62. `sqlite-lifecycle-matrix/sqlite-vtab-rescan` (Memory) Join a small input table to a parameterized virtual table. Return a fresh 64 KiB BLOB for each scan and check whether resetting the cursor releases the previous row.
63. `sqlite-lifecycle-matrix/sqlite-vtab-generator-error` (Heap) Throw after yielding one virtual row. Catch the query error, rerun with a successful iterator and check that the failed generator and its error disappear.
64. `sqlite-lifecycle-matrix/sqlite-vtab-interleaved` (Crash) Interleave two statement iterators over the same virtual table. Return one midway, exhaust the other and verify their generators close independently.
65. `sqlite-lifecycle-matrix/sqlite-tag-store-active-eviction` (Crash) Pause a tagged query iterator in a capacity-one store. Execute a different query to evict the entry, then finish the original iterator and clear the store.
66. `sqlite-lifecycle-matrix/sqlite-deserialize-old-statement` (Crash) Keep a prepared statement across `deserialize` of a valid replacement database. Handle the finalized statement error and verify a freshly prepared query succeeds.
67. `sqlite-lifecycle-matrix/sqlite-schema-reprepare` (Memory) Keep a `SELECT *` statement while dropping and recreating an empty table with alternating column layouts. Execute after each change and check for retained column metadata.
68. `sqlite-lifecycle-matrix/sqlite-close-idle-in-function` (Crash) In a user-defined function, close a separate idle statement on the same connection. Finish the outer query, close its statement and run a second query.
69. `sqlite-lifecycle-matrix/sqlite-changeset-filter` (Heap) Apply a fixed two-table changeset with a fresh filter that excludes both tables. Check that no rows changed and the connection releases the filter's captured payload.
70. `sqlite-lifecycle-matrix/sqlite-backup-concurrent` (Memory) Back up the same populated source to two files concurrently with small page batches. Await both, reopen and close the copies, delete them and check for retained backup jobs.

## Weak references and finalization

See [V8's registry cleanup](https://github.com/nodejs/node/blob/main/deps/v8/src/objects/js-weak-refs.cc)
and [process finalization](https://github.com/nodejs/node/blob/main/lib/internal/process/finalization.js).
Keep targets alive for explicit unregister tests. For collection tests, let the runner collect garbage between batches.
Never wait for a finalizer as a condition for ending a cycle.

71. `weak-lifecycle-matrix/registry-token-fanout` (Holdings) Register several live targets with one token and distinct arrays. Unregister once, verify a second call returns false and check for leftover holdings.
72. `weak-lifecycle-matrix/registry-interleaved-tokens` (Holdings) Alternate registrations under two tokens on one target. Remove the first token, add another registration under the second and then remove it. Check for skipped cells.
73. `weak-lifecycle-matrix/registry-cross-registry-token` (Holdings) Use one token and one shared payload in two registries. Unregister in reverse order and check that neither registry retains the payload after both removals.
74. `weak-lifecycle-matrix/registry-foreign-token` (Holdings) Create a token and held array in a fresh VM context. Register a host target, unregister with the foreign token and drop the context. Check for retained guest arrays.
75. `weak-lifecycle-matrix/registry-token-is-target` (Holdings) Use each short-lived target as its own unregister token. Keep the registry alive and check whether held arrays accumulate after the runner's delayed recheck.
76. `weak-lifecycle-matrix/process-finalize-both-events` (Events) Register one object for both `exit` and `beforeExit` using `process.finalization`. Unregister by object and check both listener counts on `process`.
77. `weak-lifecycle-matrix/process-finalize-selective` (Heap) Register two callbacks capturing different payloads for one long-lived object. Invoke the first returned disposer twice, then the second. Check for retained callback closures.
78. `weak-lifecycle-matrix/weakmap-value-backlink` (Heap) Store a payload that references its own key in a shared WeakMap. Drop both external references and check whether the key and payload survive together.
79. `weak-lifecycle-matrix/weakmap-crossed-keys` (Heap) Put two keys in separate shared WeakMaps, each value pointing to the opposite key. Drop both keys and count surviving pairs after collection.
80. `weak-lifecycle-matrix/weak-symbol-key` (Memory) Use fresh symbols created with `Symbol()` as keys in one WeakMap. Associate each with a large array, drop the keys and explicitly delete a second key as a control.

## Resource disposal and iterator helpers

See [disposable stack unwinding](https://github.com/nodejs/node/blob/main/deps/v8/src/objects/js-disposable-stack.cc)
and [iterator helper cleanup](https://github.com/nodejs/node/blob/main/deps/v8/src/builtins/iterator-helpers.tq).

81. `disposal-lifecycle-matrix/dispose-stack-move` (Heap) Move a stack containing adopted payloads to a new owner. Dispose both stacks, verify each callback ran once and check for values retained by the moved-from stack.
82. `disposal-lifecycle-matrix/dispose-stack-reenter` (Crash) Let a deferred callback call `dispose()` again on its own stack. Check that the remaining cleanup callbacks run exactly once.
83. `disposal-lifecycle-matrix/dispose-stack-suppressed` (Heap) Have several disposers throw errors carrying distinct payloads. Catch and inspect the `SuppressedError` chain, then drop it and check for retained errors.
84. `disposal-lifecycle-matrix/async-dispose-mixed` (Context) Register one synchronous resource and one asynchronous resource on an AsyncDisposableStack. Pause the async disposer across a turn, release it and await disposal before checking the store.
85. `disposal-lifecycle-matrix/async-dispose-rejection` (Heap) Make a middle disposer reject after an await. Verify the last cleanup still runs, handle the rejection and check for retained resources or promise callbacks.
86. `disposal-lifecycle-matrix/async-dispose-concurrent` (Crash) Call `disposeAsync()` again while the first call awaits a gated cleanup. Release the gate, settle both calls and verify the cleanup ran once.
87. `disposal-lifecycle-matrix/iterator-flatmap-take` (Heap) Flatten nested generators and stop with `take(1).toArray()`. Check that both generators run their `finally` blocks and release their payloads.
88. `disposal-lifecycle-matrix/iterator-map-throw` (Heap) Throw from a mapper after consuming one successful result. Catch the error, verify the upstream generator closed and check for retained helper callbacks.
89. `disposal-lifecycle-matrix/iterator-some-early-match` (Memory) Search a lazy sequence of large byte arrays with `filter().some()`. Stop at an early match, verify source closure and check that the matching buffer is released.
90. `disposal-lifecycle-matrix/iterator-return-during-next` (Crash) In a mapper, attempt `return()` on the currently executing helper. Handle the reentrancy error, close the iterator after unwinding and verify one upstream cleanup.

## WebAssembly

See [Node's streaming bridge](https://github.com/nodejs/node/blob/main/lib/internal/wasm_web_api.js),
[V8's WebAssembly API](https://github.com/nodejs/node/blob/main/deps/v8/src/wasm/wasm-js.cc) and
[Wasm objects](https://github.com/nodejs/node/blob/main/deps/v8/src/wasm/wasm-objects.cc).
Reuse fixed module bytes. The [existing import fixture](scenarios/webassembly-instance.ts) already calls a JavaScript function.

91. `wasm-lifecycle-matrix/wasm-stream-source-error` (Memory) Feed a valid module header to `compileStreaming`, then error the response body on the next pull. Await rejection and check for retained decoder buffers.
92. `wasm-lifecycle-matrix/wasm-stream-used-body` (Heap) Consume a Wasm response first, then pass it to `instantiateStreaming`. Catch the rejection and check whether the response and its body remain reachable.
93. `wasm-lifecycle-matrix/wasm-stream-import-reject` (Context) Stream a valid module whose required function import is missing. Await the link failure, then instantiate with valid imports and check for surviving request contexts.
94. `wasm-lifecycle-matrix/wasm-import-throws` (Heap) Instantiate one compiled module with a fresh host callback that throws a payload-bearing error. Invoke the export, handle the error and release the instance and callback.
95. `wasm-lifecycle-matrix/wasm-table-clear-function` (Heap) Store an exported function in a shared one-slot function table, call it, then clear the slot. Check for retained instances through their imported host closures.
96. `wasm-lifecycle-matrix/wasm-externref-replace` (Heap) Rotate named host objects through a shared mutable `externref` global. Read each back, assign `null` and check for old values held by the global.
97. `wasm-lifecycle-matrix/wasm-shared-memory-worker` (Memory) Send a new shared Wasm memory to a pooled worker, grow it once and verify the worker sees the new size. Drop the worker’s reference and acknowledge release before measuring.
98. `wasm-lifecycle-matrix/wasm-grow-in-import` (Crash) Have an imported callback grow the instance's non-shared memory. After returning to Wasm, write to the new page and verify the result through a fresh view.
99. `wasm-lifecycle-matrix/wasm-module-worker-clone` (Memory) Send a compiled module to a long-lived worker by structured clone. Instantiate it, return a scalar result and drop the clone. Check process resident memory across batches.
100.  `wasm-lifecycle-matrix/wasm-stream-worker-exit` (Crash) Start streaming compilation in a worker. Use a zero high water mark so the second pull signals that the header was read. Block that pull, terminate the worker and await exit.

## [Compression pipelines](scenarios/compression-lifecycle-matrix.ts)

Each encoder runs against four different pipeline endings. [Node.js documents](https://github.com/nodejs/node/blob/main/doc/api/stream.md#streampipelinesource-transforms-destination-callback)
that `pipeline()` can leave listeners behind. Compare listener growth across the five encoders before attributing it to a particular codec.

- **Events** · Finish the compressed pipeline without closing the shared destination. Check its listeners.
  `compression-lifecycle-matrix/gzip-reuse`,
  `compression-lifecycle-matrix/deflate-reuse`,
  `compression-lifecycle-matrix/raw-reuse`,
  `compression-lifecycle-matrix/brotli-reuse`,
  `compression-lifecycle-matrix/zstd-reuse`

- **Heap** · Reject the first compressed write and wait for the pipeline to destroy the encoder.
  `compression-lifecycle-matrix/gzip-reject`,
  `compression-lifecycle-matrix/deflate-reject`,
  `compression-lifecycle-matrix/raw-reject`,
  `compression-lifecycle-matrix/brotli-reject`,
  `compression-lifecycle-matrix/zstd-reject`

- **Crash** · Abort from inside the destination’s first write callback while the encoder is active.
  `compression-lifecycle-matrix/gzip-abort`,
  `compression-lifecycle-matrix/deflate-abort`,
  `compression-lifecycle-matrix/raw-abort`,
  `compression-lifecycle-matrix/brotli-abort`,
  `compression-lifecycle-matrix/zstd-abort`

- **Abort** · Fail the input after the encoder accepts a chunk. Check the shared signal after cleanup.
  `compression-lifecycle-matrix/gzip-source-error`,
  `compression-lifecycle-matrix/deflate-source-error`,
  `compression-lifecycle-matrix/raw-source-error`,
  `compression-lifecycle-matrix/brotli-source-error`,
  `compression-lifecycle-matrix/zstd-source-error`

## [Fragmented text decoding](scenarios/decoding-lifecycle-matrix.ts)

Each decoder receives a character split across byte boundaries. Builds without the requested encoding skip the case.

- **Memory** · Feed a shared decoder one byte at a time and flush. Check the resulting character.
  `decoding-lifecycle-matrix/utf-8-split`,
  `decoding-lifecycle-matrix/utf-16le-split`,
  `decoding-lifecycle-matrix/utf-16be-split`,
  `decoding-lifecycle-matrix/shift-jis-split`,
  `decoding-lifecycle-matrix/gb18030-split`

- **Heap** · Flush an incomplete character in fatal mode, catch the error and reuse the decoder.
  `decoding-lifecycle-matrix/utf-8-fatal-reset`,
  `decoding-lifecycle-matrix/utf-16le-fatal-reset`,
  `decoding-lifecycle-matrix/utf-16be-fatal-reset`,
  `decoding-lifecycle-matrix/shift-jis-fatal-reset`,
  `decoding-lifecycle-matrix/gb18030-fatal-reset`

- **Memory** · Close a decoder stream mid-character and check the replacement character.
  `decoding-lifecycle-matrix/utf-8-stream-eof`,
  `decoding-lifecycle-matrix/utf-16le-stream-eof`,
  `decoding-lifecycle-matrix/utf-16be-stream-eof`,
  `decoding-lifecycle-matrix/shift-jis-stream-eof`,
  `decoding-lifecycle-matrix/gb18030-stream-eof`

- **Context** · Abort the writer while the decoder holds a partial character. Await reader rejection.
  `decoding-lifecycle-matrix/utf-8-stream-abort`,
  `decoding-lifecycle-matrix/utf-16le-stream-abort`,
  `decoding-lifecycle-matrix/utf-16be-stream-abort`,
  `decoding-lifecycle-matrix/shift-jis-stream-abort`,
  `decoding-lifecycle-matrix/gb18030-stream-abort`

## [Fetch response decoding](scenarios/fetch-body-lifecycle-matrix.ts)

A local HTTP server returns the same 64 KiB payload. The stacked response uses gzip followed by Brotli. The identity response provides a baseline.

- **Memory** · Cancel one cloned response branch while reading the other and verify the decoded length.
  `fetch-body-lifecycle-matrix/identity-cancel-clone`,
  `fetch-body-lifecycle-matrix/gzip-cancel-clone`,
  `fetch-body-lifecycle-matrix/deflate-cancel-clone`,
  `fetch-body-lifecycle-matrix/brotli-cancel-clone`,
  `fetch-body-lifecycle-matrix/stacked-cancel-clone`

- **Context** · Pause a response after headers, abort a pending body read and wait for server-side closure.
  `fetch-body-lifecycle-matrix/identity-abort-read`,
  `fetch-body-lifecycle-matrix/gzip-abort-read`,
  `fetch-body-lifecycle-matrix/deflate-abort-read`,
  `fetch-body-lifecycle-matrix/brotli-abort-read`,
  `fetch-body-lifecycle-matrix/stacked-abort-read`

- **Heap** · Close the connection before the advertised length arrives and await the body error.
  `fetch-body-lifecycle-matrix/identity-short-body`,
  `fetch-body-lifecycle-matrix/gzip-short-body`,
  `fetch-body-lifecycle-matrix/deflate-short-body`,
  `fetch-body-lifecycle-matrix/brotli-short-body`,
  `fetch-body-lifecycle-matrix/stacked-short-body`

- **Abort** · Pipe the decoded body to a rejecting Web Stream and check the shared signal after cancellation.
  `fetch-body-lifecycle-matrix/identity-reject-write`,
  `fetch-body-lifecycle-matrix/gzip-reject-write`,
  `fetch-body-lifecycle-matrix/deflate-reject-write`,
  `fetch-body-lifecycle-matrix/brotli-reject-write`,
  `fetch-body-lifecycle-matrix/stacked-reject-write`

## [HTTP/2 stream cancellation](scenarios/multiplex-lifecycle-matrix.ts)

Each session carries two requests. Interrupt one during headers, response data, an upload, trailer negotiation or backpressure. The other must deliver both halves of its body.

- **Events** · Reset the client stream with CANCEL. Finish the sibling and check the shared session’s listeners.
  `multiplex-lifecycle-matrix/headers-reset`,
  `multiplex-lifecycle-matrix/body-reset`,
  `multiplex-lifecycle-matrix/upload-reset`,
  `multiplex-lifecycle-matrix/trailers-reset`,
  `multiplex-lifecycle-matrix/backpressure-reset`

- **Abort** · Reset on the server while a sibling is active. Check abort listeners after both streams close.
  `multiplex-lifecycle-matrix/headers-remote-reset`,
  `multiplex-lifecycle-matrix/body-remote-reset`,
  `multiplex-lifecycle-matrix/upload-remote-reset`,
  `multiplex-lifecycle-matrix/trailers-remote-reset`,
  `multiplex-lifecycle-matrix/backpressure-remote-reset`

- **Heap** · Abort just the target request and verify a sibling still receives its full response.
  `multiplex-lifecycle-matrix/headers-signal`,
  `multiplex-lifecycle-matrix/body-signal`,
  `multiplex-lifecycle-matrix/upload-signal`,
  `multiplex-lifecycle-matrix/trailers-signal`,
  `multiplex-lifecycle-matrix/backpressure-signal`

- **Crash** · Destroy the target with an error and finish its sibling on the same connection.
  `multiplex-lifecycle-matrix/headers-destroy`,
  `multiplex-lifecycle-matrix/body-destroy`,
  `multiplex-lifecycle-matrix/upload-destroy`,
  `multiplex-lifecycle-matrix/trailers-destroy`,
  `multiplex-lifecycle-matrix/backpressure-destroy`

## [Inspector object groups](scenarios/inspector-handles-lifecycle-matrix.ts)

Keep an inspector session connected across cycles. Each cycle creates a fresh remote object, inspects it and releases its group.

- **Heap** · Enumerate own and internal properties, then release the whole object group.
  `inspector-handles-lifecycle-matrix/map-properties`,
  `inspector-handles-lifecycle-matrix/closure-properties`,
  `inspector-handles-lifecycle-matrix/typed-array-properties`,
  `inspector-handles-lifecycle-matrix/proxy-properties`,
  `inspector-handles-lifecycle-matrix/generator-properties`

- **Memory** · Keep a derived object handle, release its parent, verify the child and release the group.
  `inspector-handles-lifecycle-matrix/map-child`,
  `inspector-handles-lifecycle-matrix/closure-child`,
  `inspector-handles-lifecycle-matrix/typed-array-child`,
  `inspector-handles-lifecycle-matrix/proxy-child`,
  `inspector-handles-lifecycle-matrix/generator-child`

- **Context** · Return a promise capturing the object, await it through the inspector and release its group.
  `inspector-handles-lifecycle-matrix/map-await`,
  `inspector-handles-lifecycle-matrix/closure-await`,
  `inspector-handles-lifecycle-matrix/typed-array-await`,
  `inspector-handles-lifecycle-matrix/proxy-await`,
  `inspector-handles-lifecycle-matrix/generator-await`

- **Heap** · Throw the object from a remote function and release the exception and receiver together.
  `inspector-handles-lifecycle-matrix/map-exception`,
  `inspector-handles-lifecycle-matrix/closure-exception`,
  `inspector-handles-lifecycle-matrix/typed-array-exception`,
  `inspector-handles-lifecycle-matrix/proxy-exception`,
  `inspector-handles-lifecycle-matrix/generator-exception`

## [Ownership transfers](scenarios/transfer-lifecycle-matrix.ts)

After each transfer, verify the buffer contents, exchange a port message, read and close the file, cancel the reader or finish the writer.

- **Heap** · Transfer twice through `structuredClone`, use the final owner and release it.
  `transfer-lifecycle-matrix/buffer-twice`,
  `transfer-lifecycle-matrix/port-twice`,
  `transfer-lifecycle-matrix/file-twice`,
  `transfer-lifecycle-matrix/readable-twice`,
  `transfer-lifecycle-matrix/writable-twice`

- **Memory** · Transfer into a port’s queue and move the receiving port before reading the message.
  `transfer-lifecycle-matrix/buffer-queued`,
  `transfer-lifecycle-matrix/port-queued`,
  `transfer-lifecycle-matrix/file-queued`,
  `transfer-lifecycle-matrix/readable-queued`,
  `transfer-lifecycle-matrix/writable-queued`

- **Crash** · Reject a duplicate transfer list entry, then transfer once and verify the resource still works.
  `transfer-lifecycle-matrix/buffer-duplicate`,
  `transfer-lifecycle-matrix/port-duplicate`,
  `transfer-lifecycle-matrix/file-duplicate`,
  `transfer-lifecycle-matrix/readable-duplicate`,
  `transfer-lifecycle-matrix/writable-duplicate`

- **Heap** · Send to a persistent worker, transfer back and check the returned resource.
  `transfer-lifecycle-matrix/buffer-round-trip`,
  `transfer-lifecycle-matrix/port-round-trip`,
  `transfer-lifecycle-matrix/file-round-trip`,
  `transfer-lifecycle-matrix/readable-round-trip`,
  `transfer-lifecycle-matrix/writable-round-trip`

## [Shared terminal input](scenarios/readline-input-lifecycle-matrix.ts)

Exercise a terminal with an in-memory input. Read one line through a question, a prompt, an async iterator, an event iterator or a history listener.

- **Heap** · End the input after the line is consumed and wait for the interface to close.
  `readline-input-lifecycle-matrix/question-eof`,
  `readline-input-lifecycle-matrix/prompt-eof`,
  `readline-input-lifecycle-matrix/iterator-eof`,
  `readline-input-lifecycle-matrix/line-events-eof`,
  `readline-input-lifecycle-matrix/history-eof`

- **Events** · Dispose the interface after the line and reuse the input on the next cycle.
  `readline-input-lifecycle-matrix/question-dispose`,
  `readline-input-lifecycle-matrix/prompt-dispose`,
  `readline-input-lifecycle-matrix/iterator-dispose`,
  `readline-input-lifecycle-matrix/line-events-dispose`,
  `readline-input-lifecycle-matrix/history-dispose`

- **Events** · Abort the interface controller after the first line and check the shared input’s listeners.
  `readline-input-lifecycle-matrix/question-abort`,
  `readline-input-lifecycle-matrix/prompt-abort`,
  `readline-input-lifecycle-matrix/iterator-abort`,
  `readline-input-lifecycle-matrix/line-events-abort`,
  `readline-input-lifecycle-matrix/history-abort`

- **Heap** · Send terminal EOF after the first line and check whether the interface survives.
  `readline-input-lifecycle-matrix/question-control-d`,
  `readline-input-lifecycle-matrix/prompt-control-d`,
  `readline-input-lifecycle-matrix/iterator-control-d`,
  `readline-input-lifecycle-matrix/line-events-control-d`,
  `readline-input-lifecycle-matrix/history-control-d`

## [Cancellation across dependent signals](scenarios/cancel-tree-lifecycle-matrix.ts)

Compose a persistent signal and per-cycle signals with `AbortSignal.any()`. Each operation starts before cancellation and must settle before the cycle ends.

- **Heap** · Abort one root shared by two branches. Check that the operation settles once with the original reason.
  `cancel-tree-lifecycle-matrix/once-diamond`,
  `cancel-tree-lifecycle-matrix/iterator-diamond`,
  `cancel-tree-lifecycle-matrix/interval-diamond`,
  `cancel-tree-lifecycle-matrix/pipeline-diamond`,
  `cancel-tree-lifecycle-matrix/web-pipe-diamond`

- **Context** · Abort a second input during dispatch on the first. Verify the combined signal keeps the first reason.
  `cancel-tree-lifecycle-matrix/once-dispatch`,
  `cancel-tree-lifecycle-matrix/iterator-dispatch`,
  `cancel-tree-lifecycle-matrix/interval-dispatch`,
  `cancel-tree-lifecycle-matrix/pipeline-dispatch`,
  `cancel-tree-lifecycle-matrix/web-pipe-dispatch`

- **Abort** · Cancel one input and wait for cleanup before aborting the other. Check the persistent signal.
  `cancel-tree-lifecycle-matrix/once-follow-up`,
  `cancel-tree-lifecycle-matrix/iterator-follow-up`,
  `cancel-tree-lifecycle-matrix/interval-follow-up`,
  `cancel-tree-lifecycle-matrix/pipeline-follow-up`,
  `cancel-tree-lifecycle-matrix/web-pipe-follow-up`

- **Heap** · Cancel three pending consumers with a single root. Check for retained operations.
  `cancel-tree-lifecycle-matrix/once-fanout`,
  `cancel-tree-lifecycle-matrix/iterator-fanout`,
  `cancel-tree-lifecycle-matrix/interval-fanout`,
  `cancel-tree-lifecycle-matrix/pipeline-fanout`,
  `cancel-tree-lifecycle-matrix/web-pipe-fanout`

## [Concurrent Readable operators](scenarios/concurrent-lifecycle-matrix.ts)

Start three callbacks and hold their promises until all three are in flight. Check that the source closes and every callback finishes.

- **Context** · Complete three pending callbacks in reverse order and drain the results.
  `concurrent-lifecycle-matrix/map-reverse`,
  `concurrent-lifecycle-matrix/filter-reverse`,
  `concurrent-lifecycle-matrix/flat-map-reverse`,
  `concurrent-lifecycle-matrix/for-each-reverse`,
  `concurrent-lifecycle-matrix/some-reverse`

- **Abort** · Reject the third callback before the first two finish. Check cleanup on the shared signal.
  `concurrent-lifecycle-matrix/map-late-error`,
  `concurrent-lifecycle-matrix/filter-late-error`,
  `concurrent-lifecycle-matrix/flat-map-late-error`,
  `concurrent-lifecycle-matrix/for-each-late-error`,
  `concurrent-lifecycle-matrix/some-late-error`

- **Heap** · Fail the source with operations still in flight, then release their promises.
  `concurrent-lifecycle-matrix/map-source-error`,
  `concurrent-lifecycle-matrix/filter-source-error`,
  `concurrent-lifecycle-matrix/flat-map-source-error`,
  `concurrent-lifecycle-matrix/for-each-source-error`,
  `concurrent-lifecycle-matrix/some-source-error`

- **Crash** · Abort from the first callback while two more callbacks are suspended. Settle all work.
  `concurrent-lifecycle-matrix/map-abort-first`,
  `concurrent-lifecycle-matrix/filter-abort-first`,
  `concurrent-lifecycle-matrix/flat-map-abort-first`,
  `concurrent-lifecycle-matrix/for-each-abort-first`,
  `concurrent-lifecycle-matrix/some-abort-first`

## [VM callbacks registered with a host](scenarios/realm-lifecycle-matrix.ts)

Install a guest function in an emitter, an event target, a diagnostics channel, a finalization registry or a timer. The host removes the registration in `finally`.

- **Heap** · Call a guest callback and remove its registration after a normal return.
  `realm-lifecycle-matrix/emitter-return`,
  `realm-lifecycle-matrix/target-return`,
  `realm-lifecycle-matrix/diagnostics-return`,
  `realm-lifecycle-matrix/registry-return`,
  `realm-lifecycle-matrix/timer-return`

- **Heap** · Unwind a guest exception after registration and check for retained guest closures.
  `realm-lifecycle-matrix/emitter-throw`,
  `realm-lifecycle-matrix/target-throw`,
  `realm-lifecycle-matrix/diagnostics-throw`,
  `realm-lifecycle-matrix/registry-throw`,
  `realm-lifecycle-matrix/timer-throw`

- **Context** · Reject after a guest microtask and remove the callback from the host.
  `realm-lifecycle-matrix/emitter-reject`,
  `realm-lifecycle-matrix/target-reject`,
  `realm-lifecycle-matrix/diagnostics-reject`,
  `realm-lifecycle-matrix/registry-reject`,
  `realm-lifecycle-matrix/timer-reject`

- **Crash** · Interrupt guest code after it has registered a callback. Clean up from the host and reuse it.
  `realm-lifecycle-matrix/emitter-timeout`,
  `realm-lifecycle-matrix/target-timeout`,
  `realm-lifecycle-matrix/diagnostics-timeout`,
  `realm-lifecycle-matrix/registry-timeout`,
  `realm-lifecycle-matrix/timer-timeout`
