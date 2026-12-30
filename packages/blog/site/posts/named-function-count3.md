---
title: How named-function-count3 works
description: The measure counts functions and class instances per source position in two heap snapshots, and reports the positions that grow with every run.
date: 2026-12-30
rank: 0
tags: [Heap snapshots, Method]
---

`named-function-count3` is a measure of the memory leak finder. It takes a heap snapshot before and after a number of runs, and lists the functions and classes that have more objects in the second one. Despite its name, it doesn't compare names. It compares positions in the source code.

This module, `preview.mjs`, leaks. Each `Preview` adds two listeners to `window`, and `dispose` doesn't remove them:

```js
const window = new EventTarget()
const recentFiles = []
let theme

class Theme {}

class RecentFile {}

class Preview {
  constructor(path) {
    this.options = { path }
    window.addEventListener('resize', () => this.layout())
    window.addEventListener('focus', () => this.refresh())
  }
  layout() {}
  refresh() {}
  dispose() {}
}

export function openAndClose(path) {
  theme ??= new Theme()
  recentFiles.push(new RecentFile())
  if (recentFiles.length > 5) recentFiles.shift()
  const preview = new Preview(path)
  preview.dispose()
}
```

I called `openAndClose` 5 times, took a snapshot, called it 17 more times and took another one. The figure shows how many objects each position in the file has.

<SourceTowers />

`Preview` and both listeners grow by 17, once per cycle. `RecentFile` keeps its height because the list drops old entries.

## Source positions in a heap snapshot

A heap snapshot in V8 is a JSON file. Its `nodes` array has one entry per object, and its `locations` array says where some of these objects come from. Each location has four numbers.

<LocationRecord />

`object_index` points to the object. The other three numbers form the key. Lines and columns start at 0 in the snapshot, so line 12 is line 13 in an editor.

An instance has the position of its class, and the class itself is one more object there. That is why 22 previews give a count of 23. If a class has an explicit constructor, the position is the parenthesis after `constructor`.

The next figure runs the program line by line. `new Preview(path)` is on line 24, but its objects are counted on line 10, next to the constructor.

<CodeRun />

## Grouping by position

Many functions have no name. The second snapshot has 1,028 of them, and the two listeners are among them.

<NamesAndPositions />

By name, the result would be "anonymous grew by 34". By position, it is two lines of code. Positions also separate two classes with the same name, and minified classes that are all called `e` or `t`.

## Comparing the two snapshots

The comparison subtracts the count of each key and keeps the keys that grew by at least the number of runs:

```js
const delta = newItem.count - oldItem.count
if (delta >= minCount) {
  newitems.push({ ...newItem, delta, key, oldIndex: oldItem.index })
}
```

[Counting objects in heap snapshots](./counting-objects-in-heap-snapshots) explains this threshold. In the example, it leaves 4 rows from a snapshot with 61,360 nodes:

| Step                       | Remaining |
| -------------------------- | --------- |
| Nodes in the snapshot      | 61,360    |
| Objects with a position    | 4,854     |
| Different positions        | 2,375     |
| Positions that grew        | 5         |
| Positions that grew by 17+ | 4         |

Three of the rows are `Preview` and the two listeners. The fourth is `Listener`, a class inside Node.js that wraps each event listener. It grew by 34, two per cycle.

The threshold works because leaked objects never go away. To see this for each object, I took a snapshot after every cycle:

<Lifetimes />

17 of the 22 `RecentFile` objects are gone at the end. Every `Preview` and every listener is still there.

## What keeps the objects

The measure shows which objects remain, but not why. In this example, `window` holds the listeners. Each listener uses `this`, so it holds its `Preview`.

<Retainers />

`dispose` has to remove both listeners. Removing only one leaves the preview in memory.

## From bundled code to TypeScript

VS Code ships as bundled JavaScript, where a position such as `106:12:37` says little. Two more steps make the rows readable:

1. **Source maps.** The measure records the URL and the source map of each script while VS Code runs. With them, it translates each position to the original file, line and name.
2. **Exclusions.** It removes rows from about 25 files, such as `event.ts`, `lifecycle.ts` and `linkedList.ts`. Much of VS Code creates objects there, so these files grow with almost any leak. The downside is that a leak inside one of these files stays hidden.

The rows are then sorted by their total count, not by their growth.

## A result from VS Code

This result comes from a [run on GitHub Actions](https://github.com/SimonSiefke/vscode-memory-leak-finder/actions/runs/43116144343). Each of the 37 runs opens a diff of two notebooks with 16 cells each, and closes it again.

<GrowthPerRun />

All 22 rows grew by a multiple of 37. Dividing by the number of runs shows how the rows belong together. The items that grow by 16 match the 16 cells, the text models that grow by 2 match the two notebooks, and `NotebookDiffViewModel` grows once per diff.

I would start with a row that grows by 1. One `NotebookDiffViewModel` that stays in memory can keep all the cells of its diff. The counts don't prove that. The [retaining path](./retaining-paths-in-heap-snapshots) shows what holds the object.

## What it can't see

I created five objects of each kind and checked which ones have a position:

| Has a position                   | Has no position                      |
| -------------------------------- | ------------------------------------ |
| Functions and closures           | Plain objects and arrays             |
| Instances of classes             | `Map`, `Date`, `Promise` and `Error` |
| Instances of a subclass of `Map` | Typed arrays and regular expressions |
| Generators                       | Strings and bound functions          |

- **Plain data.** A growing array of plain objects doesn't show up, unless its objects hold functions or class instances.
- **Size.** One leaked object with 50 MB and one with 50 bytes count the same.
- **Slow leaks.** A leak that happens in every second run stays below the threshold.
- **Large caches.** A cache that is still filling up looks like a leak. More runs help here.

## Run it

This command runs one scenario 17 times. The first start downloads VS Code:

```sh
node packages/cli/bin/test.js --cwd packages/e2e --only notebook-diff-editor-open.ts --run-skipped-tests-anyway --runs 17 --check-leaks --measure-after --measure named-function-count3
```

For your own code, the core of the measure fits into one script. Save it as `compare.mjs` next to `preview.mjs`:

```js
import v8 from 'node:v8'
import { openAndClose } from './preview.mjs'

async function countPositions() {
  const chunks = await v8.getHeapSnapshot().toArray()
  const { locations, nodes, snapshot, strings } = JSON.parse(Buffer.concat(chunks))
  const nameOffset = snapshot.meta.node_fields.indexOf('name')
  const counts = new Map()
  for (let i = 0; i < locations.length; i += 4) {
    const [objectIndex, scriptId, line, column] = locations.slice(i, i + 4)
    const key = `${scriptId}:${line}:${column}`
    const name = strings[nodes[objectIndex + nameOffset]] || 'anonymous'
    const item = counts.get(key) ?? { name, count: 0 }
    item.count++
    counts.set(key, item)
  }
  return counts
}

const runs = 17
for (let i = 0; i < 5; i++) openAndClose(`${i}.md`)
const before = await countPositions()
for (let i = 0; i < runs; i++) openAndClose(`${i}.md`)
const after = await countPositions()

for (const [key, { name, count }] of after) {
  const delta = count - (before.get(key)?.count ?? 0)
  if (delta >= runs) {
    console.log(key, name, count, `+${delta}`)
  }
}
```

`node compare.mjs` prints the same four rows. The script IDs differ between Node.js versions.
