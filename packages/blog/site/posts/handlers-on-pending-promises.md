---
title: Handlers on a pending promise
description: Every call to then, catch or Promise.race adds a handler to a promise that stays until the promise settles.
date: 2026-12-30
rank: 11
tags: [JavaScript, Promises]
---

A pending promise stores a list of handlers. `then()`, `catch()`, `finally()` and `await` add to this list. The handlers are released when the promise settles, and there is no way to remove one earlier.

## Debounced updates

The chat input in VS Code updates its decorations with a delay. While an update is waiting, the delay helper returns the same promise for every call:

```ts
onInput(): void {
  this.delayer.trigger(() => this.updateDecorations()).catch(handleError)
}
```

Each key press restarts the delay and adds another `catch` handler to the same promise. Fast typing keeps the promise pending, and the list grows with every character.

The measurement below adds handlers to one pending promise. The first line calls `catch()` on every change. The second line calls it once per promise.

<Lines
  title="Memory used by handlers on one pending promise"
  caption="Node.js 26.15.1 on Linux, after garbage collection."
  x-label="Changes"
  :x="[0, 1000, 10000, 50000, 100000]"
  unit="KiB"
  :series="[
    { name: 'Every change', kind: 'leak', values: [0, 154, 1490, 7436, 14858] },
    { name: 'Once per promise', kind: 'ok', values: [0, 0, 1, 13, 13] },
  ]"
/>

One handler costs about 150 bytes, plus everything that its closure captures.

## Add one handler per promise

[#351612](https://github.com/microsoft/vscode/pull/351612) remembers the last promise and skips the ones that already have a handler. In simplified code:

```ts
onInput(): void {
  const update = this.delayer.trigger(() => this.updateDecorations())
  if (update === this.lastUpdate) {
    return
  }
  this.lastUpdate = update
  update.catch(handleError)
}
```

## Promise.race

`Promise.race()` has the same effect, because it adds a handler to each promise that it receives. This loop looks harmless:

```js
while (running) {
  const job = await Promise.race([nextJob(), shutdown])
  await handle(job)
}
```

`shutdown` stays pending for the life of the process and collects a handler per iteration. In the same setup as above, 100,000 iterations used 25,012 KiB.

Use an event that supports removal instead. An `AbortSignal` with a listener that is [removed after each job](./memory-leaks-from-abort-signals) works for this.

## How to notice it

Pending handlers appear in a heap snapshot as `PromiseReaction` objects in a chain that starts at the promise. A long chain means that something keeps observing a promise that doesn't settle.
