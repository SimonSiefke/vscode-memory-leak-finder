---
title: Closures that share a scope
description: How a one-line arrow function kept every closed editor group in the VS Code extension host.
date: 2026-12-30
rank: 4
tags: [V8, Closures]
---

The arrow function `() => this.activeId` reads one property. It can still keep a large map in memory.

V8 stores captured variables in a context object. All closures that are created in the same scope share one context. If one closure needs `existingById`, the context holds `existingById`, and every other closure from that scope keeps it too.

## An example from VS Code

The extension host has a model of the open editor groups. On every update, it reuses the known groups and creates objects for new ones. In simplified code:

```js
// tabs.mjs
import v8 from 'node:v8'

class Group {
  constructor(id, getActiveId) {
    this.id = id
    this.getActiveId = getActiveId
  }
}

class Tabs {
  groups = []
  activeId = 0

  update(ids) {
    const existingById = new Map(this.groups.map((group) => [group.id, group]))
    this.groups = ids.map((id) => existingById.get(id) ?? new Group(id, () => this.activeId))
  }
}

const tabs = new Tabs()
for (let i = 1; i <= 37; i++) {
  tabs.update([i])
}
console.log('open', tabs.groups.length)
console.log('in memory', v8.queryObjects(Group, { format: 'count' }))
```

One group is open at the end, and 37 are in memory.

The new group holds its getter. The getter holds the context of the update. The context holds `existingById`, which contains the previous group. That group holds its own getter, and so on back to the first update.

<ScopeChain />

## The fix

Create the getter once, in a scope that has no map:

```js
class Tabs {
  groups = []
  activeId = 0
  getActiveId = () => this.activeId // [!code ++]

  update(ids) {
    const existingById = new Map(this.groups.map((group) => [group.id, group]))
    this.groups = ids.map((id) => existingById.get(id) ?? new Group(id, () => this.activeId)) // [!code --]
    this.groups = ids.map((id) => existingById.get(id) ?? new Group(id, this.getActiveId)) // [!code ++]
  }
}
```

The count stays at 1. In VS Code, splitting an editor twice and closing all groups 37 times left 74 group objects behind. [#354032](https://github.com/microsoft/vscode/pull/354032) has the complete change.

## Where to look

This leak needs two closures in one scope. One uses a large or old object and is short-lived, such as the callback of `map()`. The other is stored somewhere. When you store a closure, check what else its scope captures.

In a heap snapshot, the path goes through an object named `system / Context`. Its properties are the captured variables.
