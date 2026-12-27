---
title: "The leak that needed a second filename"
description: "A cache can pass a thousand open and close cycles when the test reuses one path."
date: "2026-12-27"
tags: ["JavaScript", "Caches"]
---

Open a file, ask for its outline, close it. Repeat a thousand times. The outline cache ends up with one entry.

That sounds encouraging until you see the test data.

```js
const outlines = new Map()

function outline(path, text) {
  if (!outlines.has(path)) outlines.set(path, parse(text))
  return outlines.get(path)
}

for (let i = 0; i < 1000; i++) outline('example.js', 'let x')
```

After the first iteration the test barely exercises the code you wanted to measure.

![Over 100 requests a single repeated key holds one entry, distinct keys reach 100, and a 20-entry limit levels off at 20.](./images/cache-keys.svg)

## Change one variable

Start with an empty map for each of these runs. Keep the text identical so file size and parsing complexity stay out of the comparison.

```js
for (let i = 0; i < 100; i++) {
  outline('example-' + i + '.js', 'let x')
}
console.log(outlines.size) // 100
```

The difference tells you the cache grows with distinct paths. Whether that’s a problem depends on how paths come into existence. A workspace with ten fixed files can make a good case for keeping ten outlines. An editor that creates a new temporary URI on every preview has a different workload.

## Decide what a hit is worth

If only open documents need outlines, delete the entry on close and invalidate it on edit. If reopening is common, try keeping the last twenty distinct insertions.

```js
if (outlines.size > 20) {
  const oldest = outlines.keys().next().value
  outlines.delete(oldest)
}
```

Put this just after insertion. A hit doesn’t move an entry to the back, so this evicts in insertion order. For wildly different outline sizes, consider a byte budget too.

Finally, open the first file again. Count calls to `parse` as well as map entries. That extra request tells you what you paid for the smaller cache.
