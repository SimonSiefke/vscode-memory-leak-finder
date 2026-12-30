---
title: Disposed listeners in long-lived stores
description: Disposing an object doesn't remove it from the store that owns it. The most common cause of memory leaks fixed in VS Code.
date: 2026-12-30
rank: 8
tags: [VS Code, Disposables]
---

A `DisposableStore` collects objects and disposes them together. It suits a component that creates its listeners once and is disposed later. It becomes a leak when a long-lived component adds an object for every event.

This service waits for the first response in each chat. The listener removes itself after it ran:

```ts
class TelemetryService extends Disposable {
  onNewChat(chat: Chat): void {
    const listener = this._register(
      chat.onDidComplete(() => {
        listener.dispose()
        this.report(chat)
      }),
    )
  }
}
```

The listener is gone from `chat.onDidComplete`, but `this._register()` also added it to the store of the service. The store holds the disposable, the disposable holds its callback, and the callback holds the chat.

<StoreSim />

In the real service, the number of these objects grew from 3 to 40 while 37 chats were created and deleted. [#351604](https://github.com/microsoft/vscode/pull/351604) fixed it.

## Options

**Remove it from the store.** `store.delete(listener)` disposes the object and removes it:

```ts
const listener = this._store.add(
  chat.onDidComplete(() => {
    this._store.delete(listener)
    this.report(chat)
  }),
)
```

**Use one entry per key.** A `DisposableMap` fits when the object belongs to something with an ID, such as a chat or a terminal. Call `deleteAndDispose(id)` when that thing goes away. This also covers a chat that is deleted before it completes.

**Reuse one object.** A color picker created a new pointer monitor for each drag. [#345461](https://github.com/microsoft/vscode/pull/345461) creates one monitor for the lifetime of the control.

**Pass the store to a helper that knows it.** `disposableTimeout()` accepts a store and removes itself from it when the timer fires:

```ts
this._register(disposableTimeout(callback, 100)) // [!code --]
disposableTimeout(callback, 100, this._store) // [!code ++]
```

## In a review

Look at each `_register()` call outside a constructor. If the method can run twice, the store can grow. This was the main cause in 72 of [210 merged fixes](./causes-of-memory-leaks-in-vs-code).
