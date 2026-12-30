---
title: One-time listeners for alternative events
description: Code that waits for one of two events with once() leaves the other listener behind. Three ways to remove both.
date: 2026-12-30
rank: 17
tags: [Node.js, Events]
---

Before VS Code closes a window, it asks the window for permission. The answer arrives on one of two channels:

```ts
const canceled = await new Promise((resolve) => {
  ipc.once(okChannel, () => resolve(false))
  ipc.once(cancelChannel, () => resolve(true))
})
```

`once` removes a listener after it was called. Only one of these listeners is called. The other one stays registered, together with its closure and the promise.

Channel names usually repeat, and then the second listener would run on the next event. Here each request has its own channel names, so the event never comes.

<Timeline
  title="Listeners of one request"
  :variants="[
    {
      name: 'With once',
      lanes: [
        { name: 'ok', spans: [{ from: 0, to: 45, kind: 'ok' }] },
        { name: 'cancel', spans: [{ from: 0, to: 45, kind: 'ok' }, { from: 45, to: 100, kind: 'leak', label: 'never called' }] },
      ],
      steps: [
        { at: 0, lane: 0, text: 'Both listeners are added.' },
        { at: 45, lane: 0, text: 'The window answers with ok. Only this listener is removed.' },
      ],
    },
    {
      name: 'With cleanup',
      lanes: [
        { name: 'ok', spans: [{ from: 0, to: 45, kind: 'ok' }] },
        { name: 'cancel', spans: [{ from: 0, to: 45, kind: 'ok' }] },
      ],
      steps: [
        { at: 0, lane: 0, text: 'Both listeners are added.' },
        { at: 45, lane: 0, text: 'The window answers with ok. Both listeners are removed.' },
      ],
    },
  ]"
/>

## Remove both listeners

[#315891](https://github.com/microsoft/vscode/pull/315891) uses one function that removes both listeners and then resolves the promise:

```ts
const canceled = await new Promise((resolve) => {
  const finish = (value: boolean) => {
    ipc.removeListener(okChannel, onOk)
    ipc.removeListener(cancelChannel, onCancel)
    resolve(value)
  }
  const onOk = () => finish(false)
  const onCancel = () => finish(true)
  ipc.on(okChannel, onOk)
  ipc.on(cancelChannel, onCancel)
})
```

## Use an AbortSignal

With a Node.js `EventEmitter`, a signal can remove all listeners of an operation at once:

```js
// ask.mjs
import { EventEmitter, once } from 'node:events'

async function ask(ipc, id) {
  const controller = new AbortController()
  const { signal } = controller
  try {
    return await Promise.race([once(ipc, `ok${id}`, { signal }).then(() => false), once(ipc, `cancel${id}`, { signal }).then(() => true)])
  } finally {
    controller.abort()
  }
}

const ipc = new EventEmitter()
for (let i = 0; i < 17; i++) {
  const answer = ask(ipc, i)
  ipc.emit(`ok${i}`)
  await answer
}
console.log(ipc.eventNames().length)
```

The script prints 0. With two plain `once()` calls per request, 17 listeners remain. In the browser, `addEventListener` accepts a `signal` option for the same purpose.

## Use one event

If you control both sides, send the answer as data on a single channel. Then there is one listener, and `once` is enough. It still needs a cleanup for the case that no answer arrives, such as a window that crashes.
