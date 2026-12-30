---
title: Detached DOM nodes and their neighbors
description: One reference to a removed element keeps the entire tree around it. A measurement with 17,000 nodes and a way to limit the damage.
date: 2026-12-30
rank: 12
tags: [DOM, Chrome]
---

A DOM node knows its parent, its siblings and its children. A reference to one removed node therefore keeps every node that is still connected to it.

This function creates an editor with 1,000 nodes, removes it, and keeps a reference to one empty child:

```js
const leaked = []

function openAndClose() {
  const editor = document.createElement('div')
  const minimap = document.createElement('div')
  editor.append(minimap)
  for (let i = 0; i < 499; i++) {
    const line = document.createElement('div')
    line.append(document.createElement('span'))
    editor.append(line)
  }
  document.body.append(editor)
  leaked.push(minimap)
  editor.remove()
}
```

The array contains one element per call. Chrome keeps 1,000.

<Bars
  title="DOM nodes left after 17 cycles"
  caption="Chrome 159 in headless mode. The count comes from Memory.getDOMCounters after garbage collection."
  :legend="['Remove the editor', 'Also separate its children']"
  :items="[
    { label: 'editor.remove()', value: 17000 },
    { label: 'Separate all children', value: 17, kind: 'ok' },
  ]"
/>

## Separate the nodes

The second bar uses a function that takes the tree apart:

```js
function clearNodeRecursively(node) {
  while (node.firstChild) {
    const child = node.firstChild
    child.remove()
    clearNodeRecursively(child)
  }
}
```

After that, the leaked child has no parent and no siblings. The leak still exists, but it keeps 1 node per cycle instead of 1,000.

VS Code does this when a code editor is disposed, since [#219297](https://github.com/microsoft/vscode/pull/219297). Many features add elements to an editor, and a leak in any of them would otherwise keep the complete editor DOM.

## Limits

This is protection, not a fix. JavaScript objects that the leaked element or its listeners reference are not affected. The function also takes time for each node, so it makes sense for large trees that many components share, and not for every element.

It can hide a leak as well. If a test only looks at the number of DOM nodes, 17 is easy to miss. Look at the number of nodes per cycle.

## Find the reference

In the **Memory** panel of Chrome DevTools, take a heap snapshot and filter for `Detached`. Many detached nodes usually belong to one tree. Look for the node in it that is held by something other than another DOM node, such as an array, a map or a closure. In the example above, that is the `minimap` element in the `leaked` array.
