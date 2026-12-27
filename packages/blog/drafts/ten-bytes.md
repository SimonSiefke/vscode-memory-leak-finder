---
title: "How 10 bytes can keep 100 MiB alive"
description: "A file index only needs the first ten bytes of each file. Why does it still have the entire file?"
date: "2026-12-27"
tags: ["JavaScript", "Typed arrays"]
---

Suppose you’re indexing files. Each file starts with a ten-byte identifier. You read the file, put the identifier in a map and move on.

```js
function readId(file) {
  return file.subarray(0, 10)
}

const id = readId(new Uint8Array(100 * 1024 * 1024))
console.log(id.byteLength) // 10
```

Ten bytes per file seems reasonable. Try one more line.

```js
console.log(id.buffer.byteLength) // 104857600
```

![A ten-byte view points into a 100 MiB buffer. A copy has its own ten-byte buffer.](./images/ten-bytes.svg)

## The other length

`subarray` gives you a different view of the same bytes. In fact, if you still have the original array, you can change the identifier by writing to the file array. That’s convenient while parsing the file.

The trouble starts when the identifier goes into the index. As long as you can get to `id`, you can get to `id.buffer`. You could even construct a new view over the entire file. The runtime has to preserve that possibility.

## Copy just before storing

For an ordinary `Uint8Array`, change one line.

```js
function readId(file) {
  return file.slice(0, 10)
}
```

Now both lengths are ten. If your input might also be a Node.js `Buffer`, use `Uint8Array.from(file.subarray(0, 10))`. [Buffer.slice](https://nodejs.org/api/buffer.html#bufslicestart-end) also makes a view.

There’s a useful check before making this change everywhere. Find out how many **distinct buffers** the index keeps. A thousand identifiers pointing into the same file share one allocation. A thousand identifiers from a thousand files can keep a thousand allocations alive.

And if the index already keeps the complete files for another reason, copying the identifiers buys you nothing. Look for the last owner of the file.
