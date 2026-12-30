---
title: Buffer slices retain the whole buffer
description: An empty slice kept a 6.8 MB log file in memory. When to copy a slice instead of storing it.
date: 2026-12-30
rank: 6
tags: [JavaScript, Buffers]
---

`Uint8Array.prototype.subarray()` and `Buffer.prototype.slice()` don't copy any bytes. They return a view of the same memory. As long as the view exists, the complete buffer stays in memory.

## A cache with zero bytes

The agent debug logs in VS Code read a file with one JSON record per line. A read can end in the middle of a line, so the reader keeps the unfinished bytes for the next read:

```ts
const lastNewline = lastIndexOfNewline(buffer)
appendRecords(buffer.slice(0, lastNewline + 1).toString(), records)
cache.pendingBytes = buffer.slice(lastNewline + 1)
```

Usually the file ends with a newline. Then `pendingBytes` has a length of 0, and it looks as if nothing is stored. The empty view still belongs to the buffer that contains the file.

<BufferSlice />

After the same log was opened three times, the cache held a buffer with 6,840,361 bytes and zero bytes left to parse.

## Copy the part you keep

```ts
cache.pendingBytes = buffer.slice(lastNewline + 1) // [!code --]
cache.pendingBytes = buffer.slice(lastNewline + 1).clone() // [!code ++]
```

`clone()` belongs to the buffer class of VS Code. The merged fix in [#354023](https://github.com/microsoft/vscode/pull/354023) also skips the copy when the file has no complete line, because the reader then needs the whole buffer.

With plain typed arrays, `slice()` copies and `subarray()` doesn't. This script keeps the rest of 100 buffers with 1 MiB each:

```js
// slice.mjs
const method = process.argv[2]
const pending = []
globalThis.gc()
const before = process.memoryUsage().arrayBuffers
for (let i = 0; i < 100; i++) {
  const file = new Uint8Array(1024 * 1024).fill(10)
  pending.push(file[method](file.length))
}
globalThis.gc()
await new Promise((resolve) => setTimeout(resolve, 50))
globalThis.gc()
const after = process.memoryUsage().arrayBuffers
console.log(method, Math.round((after - before) / 1024 / 1024), 'MiB')
```

`node --expose-gc slice.mjs subarray` prints 100 MiB. With `slice`, it prints 1 MiB, because the last buffer is not collected yet.

| Call                  | Result |
| --------------------- | ------ |
| `Uint8Array#slice`    | Copy   |
| `Uint8Array#subarray` | View   |
| `Buffer#slice`        | View   |
| `Buffer#subarray`     | View   |
| `Buffer.from(buffer)` | Copy   |

Views are the right choice while you process a buffer. Copy when a small part has to outlive the rest.
