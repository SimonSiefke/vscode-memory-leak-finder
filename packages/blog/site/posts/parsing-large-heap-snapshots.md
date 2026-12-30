---
title: Parsing large heap snapshots in Node.js
description: Two changes cut the time to load a 390 MB heap snapshot from 7.71 to 3.72 seconds, without giving up streaming.
date: 2026-12-30
rank: 20
tags: [Performance, Heap snapshots]
---

A heap snapshot is one JSON object. A snapshot of VS Code can have several hundred megabytes. `JSON.parse` needs the complete text in memory, and the text can be larger than the longest string that V8 allows.

The memory leak finder therefore reads the file as a stream. The important parts of the file are simple:

```json
{
  "snapshot": { "meta": {} },
  "nodes": [9, 1, 1, 0, 6],
  "edges": [1, 1, 6, 5],
  "strings": ["<dummy>", "", "(GC roots)"]
}
```

The numbers go directly into a `Uint32Array`, which uses 4 bytes per number.

<Bars
  title="Time to load a 390 MB snapshot"
  caption="Median of 5 runs, each in a new process. The snapshot has 54 million numbers and 136 MB of strings. The machine was busy with other work, so the times are not exact."
  unit="s"
  :legend="['Before', 'After']"
  :items="[
    { label: 'Before', value: 7.71 },
    { label: 'Numbers only', value: 6.42, kind: 'ok' },
    { label: 'Strings only', value: 4.94, kind: 'ok' },
    { label: 'Both', value: 3.72, kind: 'ok' },
  ]"
/>

## Numbers

The old parser looked up the type of each character in a table and used a `switch`. It also had to expect the end of the chunk after each digit.

The new parser searches for the last comma in the chunk first. All numbers before it are complete, so the inner loop needs no check for the end:

```js
let digit = data[i] ^ 48
if (digit < 10) {
  let value = digit
  i++
  while ((digit = data[i] ^ 48) < 10) {
    value = (Math.imul(value, 10) + digit) | 0
    i++
  }
  array[arrayIndex++] = value
}
```

`data[i] ^ 48` maps the characters `0` to `9` to the numbers 0 to 9, and all other bytes to 10 or more. One comparison replaces the table. `Math.imul` keeps the calculation in 32-bit integers.

For the numbers alone, the time went from 1,367 ms to 540 ms ([#3763](https://github.com/SimonSiefke/vscode-memory-leak-finder/pull/3763)).

## Strings

The old code searched for the end of each string, decoded it and replaced its escape sequences. The result was then cloned to send it from the worker to the parent thread.

`JSON.parse` does this work faster, but it needs complete JSON. The worker now splits the section into chunks of about 1 MB and makes each one a valid array. If a string is cut off at the end of a chunk, it moves to the next chunk.

The chunks are transferred to the parent thread without a copy and parsed there. The worker reads the next part of the file in the meantime. Peak memory went down from 902 MB to 606 MB, because the worker no longer holds all strings ([#3764](https://github.com/SimonSiefke/vscode-memory-leak-finder/pull/3764)).

## Testing a parser that works on chunks

Most mistakes in such a parser happen at the border between two chunks. The tests parse a short input once for each possible chunk size, starting with 1 byte. This puts a border at every position.

For real snapshots, a hash of the complete result was compared before and after the change.
