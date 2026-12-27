---
title: "The listener added after dispose()"
description: "Close a preview while it loads and the cleanup can run before there’s anything to clean up."
date: "2026-12-27"
tags: ["JavaScript", "Async"]
---

There’s a button to open a preview and a button to close it. Open, wait for the contents, close. The editor has exactly as many listeners as it did before.

Now open the preview and immediately close it.

```js
class Preview {
  async open(editor) {
    this.theme = await editor.loadTheme()
    this.subscription = editor.onChange(() => this.render())
  }

  dispose() {
    this.subscription?.dispose()
  }
}
```

The optional chain handles a missing subscription nicely. A few milliseconds later, the subscription arrives.

![Fast close runs dispose before registration. With a lifetime check, the continuation returns without subscribing.](./images/late-subscription.svg)

## Test the order directly

You could slow down the network. A more reliable test is to give the test control over `loadTheme`.

```js
const theme = Promise.withResolvers()
const listeners = new Set()
const editor = {
  loadTheme: () => theme.promise,
  onChange(fn) {
    listeners.add(fn)
    return { dispose: () => listeners.delete(fn) }
  },
}

const preview = new Preview()
const opening = preview.open(editor)
preview.dispose()
theme.resolve('dark')
await opening
console.log(listeners.size) // 1
```

The test deliberately never fires an event. Just registering the callback gives the editor a way to reach the closed preview.

## Check the lifetime after the wait

For a preview that opens once, set `this.closed = true` at the start of `dispose`. In `open`, check it at the point where work resumes.

```js
const theme = await editor.loadTheme()
if (this.closed) return
this.theme = theme
this.subscription = editor.onChange(() => this.render())
```

Run the same sequence and the set is empty. Keep the original slow-close test too. It exercises the line that actually disposes the subscription.

If you reuse a preview for another file, a boolean can become false again while the first load is still pending. Give each load its own token and compare it with the current one before installing the result. Otherwise yesterday’s theme can arrive in today’s preview.
