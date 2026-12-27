---
title: "Did the garbage collector get my object?"
description: "Test a closed panel and an open panel side by side without keeping either alive by accident."
date: "2026-12-27"
tags: ["Node.js", "WeakRef"]
---

Suppose you want a test that fails if a search panel is still alive after you close it. The obvious first step is to save the panel so you can check on it later.

That’s also a very effective way to keep the panel alive.

## Keep a receipt

A `WeakRef` lets you ask whether an object is still available. Let’s open two panels and close one. The other one gives us a control.

```js
import { setImmediate } from 'node:timers/promises'

const open = new Set()

function visit(close) {
  const panel = { title: 'Search' }
  open.add(panel)
  const ref = new WeakRef(panel)
  if (close) open.delete(panel)
  return ref
}

const closed = visit(true)
const live = visit(false)

for (let i = 0; i < 5; i++) {
  await setImmediate()
  global.gc()
  console.log(!!closed.deref(), !!live.deref())
}
console.log(open.size)
```

Save the file as `panels.mjs` and run `node --expose-gc panels.mjs`. On Node.js 26.14.0 all five lines said `false true`, followed by a set size of one.

![Both panels exist at creation. At each of five later checks the closed one is gone and the open one is still present.](./images/weak-reference-test.svg)

## Why wait?

Move the first collection into `visit`, right after deleting the panel. You’ll be checking too early. Creating a weak reference or successfully reading one keeps its target available through the [current JavaScript job](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/WeakRef#notes_on_weakrefs). Give the runtime another turn between attempts.

Now comment out `open.delete(panel)`. Both columns should stay true. This is the most useful part of writing the test. You’ve shown that it can catch the bug you’re worried about.

A surviving object on one attempt is weak evidence. Collection timing varies, even with an explicit request. In a regression test, also check the deterministic part of the contract, such as membership in `open`. If a target keeps surviving after that passes, take a snapshot and look for the other owner.
