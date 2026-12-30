---
title: Cleanup in multi-window applications
description: Three ways to leak a closed window in an application where several windows share one JavaScript context.
date: 2026-12-30
rank: 16
tags: [VS Code, Electron]
---

An editor in VS Code can move to its own window. All of these windows share one JavaScript context, so a module-level map can hold data for a window that was closed long ago. A leaked window is expensive, because it keeps its document.

## A listener that reacts to another window

VS Code watches the pixel ratio of each window. The monitor used `Event.once` to wait for its window to close:

```ts
Event.once(onDidUnregisterWindow)((window) => {
  if (window.id === targetWindowId) {
    monitor.dispose()
    monitors.delete(targetWindowId)
  }
})
```

The event fires for every window. `Event.once` removes the listener after the first call, whether the condition matched or not.

<Timeline
  title="Two windows and a one-time listener"
  :variants="[
    {
      name: 'Close A first',
      lanes: [
        { name: 'Window A', spans: [{ from: 0, to: 40, kind: 'work' }] },
        { name: 'Window B', spans: [{ from: 15, to: 75, kind: 'work' }] },
        { name: 'Listener for window B', spans: [{ from: 15, to: 40, kind: 'ok' }] },
        { name: 'Monitor for window B', spans: [{ from: 15, to: 75, kind: 'ok' }, { from: 75, to: 100, kind: 'leak', label: 'leaked' }] },
      ],
      steps: [
        { at: 15, lane: 1, text: 'Window B opens and registers a one-time listener.' },
        { at: 40, lane: 2, text: 'Window A closes. The listener runs, the ID doesn\'t match, and the listener is removed.' },
        { at: 75, lane: 3, text: 'Window B closes. No listener is left to remove its monitor.' },
      ],
    },
    {
      name: 'Close B first',
      lanes: [
        { name: 'Window A', spans: [{ from: 0, to: 85, kind: 'work' }] },
        { name: 'Window B', spans: [{ from: 15, to: 60, kind: 'work' }] },
        { name: 'Listener for window B', spans: [{ from: 15, to: 60, kind: 'ok' }] },
        { name: 'Monitor for window B', spans: [{ from: 15, to: 60, kind: 'ok' }] },
      ],
      steps: [
        { at: 15, lane: 1, text: 'Window B opens and registers a one-time listener.' },
        { at: 60, lane: 3, text: 'Window B closes. The ID matches and the monitor is removed.' },
      ],
    },
  ]"
/>

A test with a single extra window passes. With two windows and 37 cycles, the map grew from 3 to 40 entries. The fix keeps the listener until its own window closes ([#338257](https://github.com/microsoft/vscode/pull/338257)).

## Maps with a window ID as key

The animation frame scheduler had four maps with one entry per window, and no code to remove them. The font measurements had another one. Each needs a listener for closed windows.

Removing the entry once is not always enough. A callback that runs after the window closed can create the entry again. The scheduler now ignores late frames, and the font cache doesn't create an entry for a window that is gone ([#338263](https://github.com/microsoft/vscode/pull/338263), [#338255](https://github.com/microsoft/vscode/pull/338255)).

## Listeners on the active document

The terminal registered a click listener on `activeDocument`, the document of the focused window. If the user moved to another window while the terminal started, the listener was added to the wrong document. The terminal then kept that document after its window was closed.

The listener now belongs to the terminal element, which moves between windows together with the terminal ([#354033](https://github.com/microsoft/vscode/pull/354033)).

## What to test

- Open two extra windows and close them in both orders.
- Move a component to another window and close the window it came from.
- Close a window while an animation frame or a request is pending.
