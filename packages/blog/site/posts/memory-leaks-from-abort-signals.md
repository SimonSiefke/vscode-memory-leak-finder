---
title: Memory leaks from abort signals
description: How abort listeners on a long-lived AbortSignal retain memory, how to remove them, and how to find these leaks with an AI agent.
date: 2026-12-22
tags: [AbortSignal, AI]
---

An `AbortSignal` is a convenient way to cancel things. It is also a convenient way to leak memory. The same mistake can be found in many projects: an `abort` listener that is added, but not always removed.

## Example

Fastify can close a server when a signal aborts. In simplified code, `listen` does this:

```js
listen({ port, signal }) {
  const onAborted = () => {
    this.close()
  }
  signal.addEventListener('abort', onAborted, { once: true })
  // ... listen on the port
}
```

Nothing removes the listener when the server is closed in another way, such as with `app.close()`. The signal keeps `onAborted`, and `onAborted` keeps the server.

![Bar chart of 12 functions and classes that grew. Server, Listener and onAborted each grew by 17.](/fastify-abort-signal-leak.svg)

## Remove the listener

To fix the leak, remove the listener when the server closes:

```js
signal.addEventListener('abort', onAborted, { once: true })
// [!code ++:4]
this.onClose((instance, done) => {
  signal.removeEventListener('abort', onAborted)
  done()
})
```
