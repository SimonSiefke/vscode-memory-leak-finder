---
title: Retaining paths in heap snapshots
description: A heap snapshot in 3D. One event listener keeps a closed session and 221 objects in memory.
date: 2026-12-30
rank: 3
tags: [Heap snapshots, V8]
---

V8 frees an object when no path of references leads to it from a root, such as the global object. To fix a leak, you need to find the path that should not exist. It is called the retaining path.

Here an application has an event emitter that lives as long as the program. A session adds a listener to it. The session is closed, but the listener stays:

```js
class Emitter {
  listeners = new Set()
  on(listener) {
    this.listeners.add(listener)
  }
}

class Session {
  constructor(bus) {
    this.document = new Document()
    this.history = createHistory()
    bus.on(() => this.refresh())
  }
  refresh() {}
}

class Application {
  bus = new Emitter()
}
```

<HeapGraph />

The session object itself has 104 bytes. Because of the listener, V8 also has to keep the document, its 24 lines, their tokens and the history. Together that is 221 objects.

## Read the path

The snapshot contains this path from the application to the session:

<RetainingPath
  title="Path from the application to the session"
  caption="The label above each object is the reference that holds it."
  :nodes="[
    { name: 'Application', kind: 'live' },
    { via: 'bus', name: 'Emitter', kind: 'live' },
    { via: 'listeners', name: 'Set', kind: 'live' },
    { via: 'table entry', name: '() => this.refresh()', note: 'closure' },
    { via: 'context', name: 'Context', note: 'variables of the constructor' },
    { via: 'this', name: 'Session' },
  ]"
/>

Read it from the end of the leaked object towards the root. At each step, ask whether this reference should still exist after the session is closed. The session may keep its document. The closure may keep the session, because it calls `refresh()`. The set should not keep the closure. That is the reference to remove.

## Find it in DevTools

1. Load the snapshot in the **Memory** panel of Chrome DevTools.
2. Search for the class name, `Session`.
3. Select an instance and read the **Retainers** section. It shows the same path, with the leaked object at the top.

The **Retained Size** column shows how much memory V8 could free together with an object. A small object with a large retained size is a good place to start.

An object can have several retaining paths. After you remove one, take a new snapshot. If the object is still there, look for the next path.
