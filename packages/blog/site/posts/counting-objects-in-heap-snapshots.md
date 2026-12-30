---
title: Counting objects in heap snapshots
description: How to separate a leak from caches and lazy initialization by comparing the growth of each class with the number of cycles.
date: 2026-12-30
rank: 2
tags: [Heap snapshots, Method]
---

Memory usage goes up for many reasons. A cache fills, a service starts on first use, V8 compiles a function. The total number of bytes can't tell these apart from a leak.

Counts can. If an action leaks one object, then 17 repetitions leak 17 objects. The memory leak finder uses this rule:

1. Run the action a few times as a warmup.
2. Collect garbage and take a heap snapshot.
3. Run the action N times.
4. Collect garbage and take a second snapshot.
5. Report each function or class that grew by at least N.

## Choosing the number of cycles

The rule needs enough cycles. With 3 cycles, a cache for 5 keys looks the same as a leak.

<GrowthSim />

Move the first slider to 17. The cache can't keep up with the number of cycles, but the history with 20 items can. A warmup of 4 or more cycles fixes that too, because the history then starts partly filled. With 25 warmup cycles, only the leak grows at all.

## Reproduce it

The simulation follows the counts of this script, which reads real heap snapshots with Node.js:

```js
// count.mjs
import v8 from 'node:v8'

class Listener {}
class HistoryItem {}
class CacheEntry {}
class LazyService {}

const listeners = []
const history = []
const cache = new Map()
let service
let id = 0

function cycle() {
  listeners.push(new Listener())
  history.push(new HistoryItem())
  if (history.length > 20) {
    history.shift()
  }
  cache.set(id++ % 5, new CacheEntry())
  service ??= new LazyService()
}

async function countObjects() {
  const chunks = await v8.getHeapSnapshot().toArray()
  const { nodes, snapshot, strings } = JSON.parse(Buffer.concat(chunks))
  const { node_fields: fields, node_types: types } = snapshot.meta
  const counts = {}
  for (let i = 0; i < nodes.length; i += fields.length) {
    if (types[0][nodes[i]] === 'object') {
      const name = strings[nodes[i + 1]]
      counts[name] = (counts[name] ?? 0) + 1
    }
  }
  return counts
}

const [warmup, runs] = process.argv.slice(2).map(Number)
for (let i = 0; i < warmup; i++) cycle()
const before = await countObjects()
for (let i = 0; i < runs; i++) cycle()
const after = await countObjects()

for (const name of ['Listener', 'HistoryItem', 'CacheEntry', 'LazyService']) {
  console.log(name, (after[name] ?? 0) - (before[name] ?? 0))
}
```

`node count.mjs 5 17` prints a growth of 17, 15, 0 and 0.

## Reading the result

The size of the growth is a hint. A class that grows by 34 in 17 cycles leaks two objects per cycle. In a list with many rows, start with the class that grows by exactly one per cycle. It is often the owner of the others.

A row in the result is still a lead, not proof. A cache with a limit of 1,000 entries passes this test as a leak. Run more cycles, and check whether the growth stops.
