---
title: "I deleted the cache entry. Nothing was freed."
description: "A heap snapshot experiment where removing either reference saves zero bytes and removing both saves 32,912."
date: "2026-12-27"
tags: ["V8", "Heap snapshots"]
---

A heap snapshot shows an array you thought you’d thrown away. Follow the shortest path to it and you find a cache. Clear the cache, take another snapshot and the array is still there.

You may have found exactly the right line of code. There can be two of them.

```js
class Rows {
  items = new Array(4096).fill('row')
}

const owners = {}
owners.cache = owners.listener = new Rows()
```

Both fields point to the same instance. Imagine that one is used for rendering and the other for handling clicks.

![Removing cache alone or listener alone releases zero bytes. Removing both makes 32,912 bytes of new objects unreachable in the fixture.](./images/two-owners.svg)

## Try deleting a field on paper

The [retainer experiment](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/memory-leak-finder/test/fixtures/retainer-cut-impact.mjs) creates three instances. One has a single owner, one has two and one has three. Run it from a checkout of Memory Leak Finder with dependencies installed.

```sh
node packages/memory-leak-finder/test/fixtures/retainer-cut-impact.mjs
```

The collector works on a graph from heap snapshots. It skips a field, walks from the roots again and adds up the sizes of newly allocated objects it can no longer reach. The application still has all its fields.

On Node.js 26.14.0, skipping either field of the two-owner instance alone gave zero bytes. Skipping both gave 32,912 bytes across three objects. For the three-owner instance, skipping two fields still gave zero.

## What to fix first

Find out whether each path is supposed to exist. An active click handler may legitimately need the rows. If so, emptying the cache early won’t reduce the live set yet. Check again after closing the view.

The number is an estimate from one heap graph. It excludes objects present at baseline and says little about how much memory the operating system will get back. The useful result is the pair of field names. They give you two concrete places to check when the view goes away.
