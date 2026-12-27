---
title: "Reading a V8 heap snapshot in 20 lines"
description: "Find 17 bookmarks in a JSON file that barely mentions the word Bookmark."
date: "2026-12-27"
tags: ["V8", "Heap snapshots"]
---

Open a `.heapsnapshot` file in a text editor and search for the name of a class. You might find its source code. You might find the name by itself. Counting the matches tells you very little about how many instances you have.

Let’s put a known number of objects in a small test process.

```js
import { writeHeapSnapshot } from 'node:v8'

class Bookmark {}
globalThis.examples = Array.from({ length: 17 }, () => new Bookmark())
console.log(writeHeapSnapshot())
```

Run that file with Node.js. The global keeps the bookmarks around until the snapshot is written. Pass the printed filename to the script below.

## Find the width of a row

The `nodes` array is a long list of numbers. The snapshot contains its own instructions for breaking that list into records. Here’s one record from a run on Node.js 26.14.0.

![The record starts with 3 and 13774. Looking these up in the type and string tables gives object and Bookmark.](./images/reading-a-heap-snapshot.svg)

```js
import { readFileSync } from 'node:fs'

const { snapshot, nodes, strings } = JSON.parse(
  readFileSync(process.argv[2], 'utf8')
)
const { node_fields: fields, node_types: types } = snapshot.meta
const type = fields.indexOf('type')
const name = fields.indexOf('name')
const names = types[type]
let count = 0

for (let i = 0; i < nodes.length; i += fields.length) {
  if (names[nodes[i + type]] !== 'object') continue
  if (strings[nodes[i + name]] === 'Bookmark') count++
}
console.log(count)
```

Run `node read.mjs your-file.heapsnapshot`. The result here was 17. Notice that the loop never mentions the number six. [V8’s snapshot format](https://nodejs.org/api/v8.html#v8writeheapsnapshotfilename-options) can change, so the script reads the record width from the file.

## Try changing just the type

Replace `'object'` with `'closure'`. Now you’re looking for functions with that name, including the constructor. Adding another hundred bookmarks needn’t add another constructor.

Use a tiny test process for this exercise. Writing a snapshot pauses the process and parsing the whole file takes extra memory. And keep the file local. The string table can contain whatever text the application was working with.
