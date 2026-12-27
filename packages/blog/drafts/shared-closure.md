---
title: "The function that kept a megabyte without reading it"
description: "Two tiny functions share a scope. Keep one, discard the other and count what V8 keeps."
date: "2026-12-27"
tags: ["V8", "Closures"]
---

Which of these two functions would you feel comfortable putting in a cache?

```js
import { queryObjects } from 'node:v8'

class Payload {
  bytes = new Uint8Array(1024 * 1024)
}

function make(id) {
  const data = new Payload()
  return { size: () => data.bytes.length, key: () => id }
}
```

`size` obviously needs the data. `key` returns a number. Let’s keep only the keys.

## Move one line into another function

Here’s a second version. It still constructs the payload and still returns both functions. The only difference is where the key function gets created.

```js
function keyFor(id) {
  return () => id
}

function separate(id) {
  const data = new Payload()
  return { size: () => data.bytes.length, key: keyFor(id) }
}

for (const factory of [make, separate]) {
  const keys = Array.from({ length: 8 }, (_, i) => factory(i).key)
  console.log(queryObjects(Payload), keys[7]())
}
```

Run both blocks together as an `.mjs` file. On Node.js 26.14.0 the two lines were `8 7` and `0 7`. Both sets of keys worked. Only the first set kept the payloads.

![Eight live Payload objects when the closures share a scope and zero when keyFor creates the keys separately.](./images/shared-closure.svg)

## Follow the context

In a V8 heap snapshot, look between the surviving function and the payload. You may find a `system / Context` object there. V8 can store variables used by sibling closures in a [shared environment](https://v8.dev/features/weak-references). The surviving sibling can keep that environment around after the other function has gone away.

This depends on the engine and its optimizations. A source search for `data` inside `key` would miss it entirely.

There’s an even simpler fix for this particular cache. Call `key()` once and store the number. That works if the key is supposed to be a snapshot. If it needs to keep reading changing state, give the reader a small scope of its own.
