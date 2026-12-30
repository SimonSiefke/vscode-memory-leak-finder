---
title: Causes of 210 memory leaks in VS Code
description: A classification of 210 merged pull requests. Two thirds of the leaks come from objects without an owner, or with an owner that lives too long.
date: 2026-12-30
rank: 1
tags: [VS Code, Data]
---

Between June 2023 and December 2026, 210 pull requests with "leak" in the title were merged into [microsoft/vscode](https://github.com/microsoft/vscode/pulls?q=is%3Apr+is%3Amerged+author%3ASimonSiefke+leak+in%3Atitle) from one author. This post sorts them by the main cause of the leak.

<LeakCauses />

## Ownership

VS Code has an explicit model for cleanup. An object that holds a resource has a `dispose()` method, and an owner calls it. 138 of the 210 fixes repair this model in one of two places.

In 66 fixes, nobody called `dispose()`. The object was created and never registered with an owner:

```ts
// [!code --]
this.splitView = new SplitView(container, options)
// [!code ++]
this.splitView = this._register(new SplitView(container, options))
```

In 72 fixes, the object had an owner, but the owner lived longer than the object. A common form is a call to `_register()` in a method that runs many times:

```ts
setInput(input: EditorInput): void {
  // [!code --]
  this._register(input.onWillDispose(() => this.close()))
  // [!code ++]
  this.inputListener.value = input.onWillDispose(() => this.close())
}
```

The second form is harder to see in a review, because the code does register the listener. The question to ask is how often the line runs during the life of `this`.

## Collections

38 fixes remove an entry from a map, a set or an array. The code that adds the entry is usually next to the feature. The code that has to remove it belongs to an event somewhere else, such as a closed window, a closed notebook or an unregistered provider.

## Timing

Another 11 fixes handle a result that arrives after its owner was disposed or its request was canceled. These leaks don't appear when every operation finishes before the next step. [Results that arrive after cancellation](./results-after-cancellation) shows an example.

## Size of a fix

The fixes are small. Without tests, half of them change 9 lines or fewer. Most of the work is to find the line.

## Limits

These numbers describe the leaks that were found, not all leaks in VS Code. The search used end-to-end scenarios and heap snapshots, which favor leaks that repeat on every cycle. The categories were assigned from the diff and the description of each pull request.
