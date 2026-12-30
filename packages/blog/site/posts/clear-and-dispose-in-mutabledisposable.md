---
title: clear() and dispose() in MutableDisposable
description: A disposed MutableDisposable ignores new values without an error. How this kept code actions of closed files in memory.
date: 2026-12-30
rank: 18
tags: [VS Code, Disposables]
---

`MutableDisposable` is a helper class in VS Code. It holds one disposable at a time. When you assign a new value, it disposes the old one.

```ts
const holder = new MutableDisposable()
holder.value = first
holder.value = second // disposes first
```

It has two methods that dispose the current value:

- `clear()` empties the holder. You can assign a new value afterwards.
- `dispose()` ends the life of the holder. It ignores each value that is assigned later.

Both look the same until something is assigned again.

## The leak

The editor keeps the current quick fixes in such a holder. Requesting new ones called `dispose()` on it, although the holder was needed again a moment later:

```ts
trigger(trigger: CodeActionTrigger): void {
  this.oracle.trigger(trigger)
  this.codeActions.dispose() // [!code --]
  this.codeActions.clear() // [!code ++]
}
```

<HolderSteps />

After the first call, no set of quick fixes was disposed any more. The extension host then kept the commands, the edits and the diagnostics of each set. After a quick fix was applied 37 times, objects of 37 closed documents were still in memory ([#330142](https://github.com/microsoft/vscode/pull/330142)).

## Why there is no error

Ignoring the value is intentional. A request can finish after its owner was disposed, and an exception would only add noise. The disadvantage is that the late value is not disposed either. Nobody owns it from then on.

For values from async code, check the owner first:

```ts
const actions = await getCodeActions(model, token)
if (this.isDisposed) {
  actions.dispose()
  return
}
this.codeActions.value = actions
```

## Rule

Call `dispose()` on a holder only from the `dispose()` method of its owner. If the holder is registered with `this._register(new MutableDisposable())`, this happens automatically, and `clear()` is the only one of the two methods you need to call.
