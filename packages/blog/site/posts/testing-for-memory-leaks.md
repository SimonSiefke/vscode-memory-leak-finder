---
title: Testing for memory leaks in Node.js
description: A regression test for a memory leak with node:test and v8.queryObjects, without a heap snapshot or a memory limit.
date: 2026-12-30
rank: 15
tags: [Node.js, Testing]
---

A test that compares `process.memoryUsage()` with a limit is unreliable. The result depends on the garbage collector, on compiled code and on the tests that ran before.

It is more precise to count the instances of one class. `v8.queryObjects()` runs a garbage collection and returns the number of objects that have a given constructor in their prototype chain.

```js
// panel.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { queryObjects } from 'node:v8'

class Panel {
  constructor(window) {
    window.addEventListener('resize', () => this.layout())
  }
  layout() {}
  dispose() {}
}

async function countPanels() {
  await setTimeout(0)
  return queryObjects(Panel, { format: 'count' })
}

test('disposed panels are released', async () => {
  const window = new EventTarget()
  const cycle = () => {
    const panel = new Panel(window)
    panel.dispose()
  }

  cycle()
  const before = await countPanels()
  for (let i = 0; i < 17; i++) {
    cycle()
  }
  const after = await countPanels()

  assert.equal(after - before, 0)
})
```

The test fails with `17 !== 0`, because `dispose()` doesn't remove the listener. A version that removes it passes.

<Timeline
  title="Parts of the test"
  :variants="[
    {
      name: 'Test',
      lanes: [
        {
          name: 'Cycles',
          spans: [
            { from: 0, to: 12, kind: 'work' },
            { from: 28, to: 80, kind: 'work', label: '17 cycles' },
          ],
        },
        {
          name: 'Counts',
          spans: [
            { from: 14, to: 26, kind: 'ok' },
            { from: 82, to: 94, kind: 'ok' },
          ],
        },
      ],
      steps: [
        { at: 0, lane: 0, text: 'The warmup creates everything that is created only once.' },
        { at: 14, lane: 1, text: 'The first count is the baseline.' },
        { at: 28, lane: 0, text: 'Each cycle creates and disposes one panel.' },
        { at: 82, lane: 1, text: 'The second count has to be equal to the first.' },
      ],
    },
  ]"
/>

## Details that matter

**Create the object in its own function.** A variable in the test function can keep the last panel alive.

**Wait for a new task before counting.** `WeakRef` keeps its target alive until the current job ends. The same applies when the code under test uses `deref()`.

**Compare two counts.** Checking for zero fails as soon as another test in the file creates a panel.

**Break the fix once.** Remove the `removeEventListener` call and run the test. If it still passes, it doesn't test the leak.

`v8.queryObjects()` is experimental and prints a warning. It is available since Node.js 20.13 and 22.0.

## Checking disposables

A project with explicit cleanup can test without the garbage collector. VS Code tracks each disposable that is created during a test. `ensureNoDisposablesAreLeakedInTestSuite()` fails the test if one of them was not disposed, and prints where it was created.

This check finds missing `dispose()` calls. It doesn't find an entry that stays in a map, or a disposed object that is still referenced. Those need a count.
