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

Nothing removes the listener when the server is closed in another way, such as with `app.close()`. The signal keeps `onAborted`, and `onAborted` keeps the server. When several servers use the same signal, for example in tests, every closed server stays in memory for as long as the signal exists.

This chart shows 12 of the 135 functions and classes that grew after starting and closing 17 servers. Black is the count before, and red is what the 17 servers left behind:

![Bar chart of 12 functions and classes that grew. Server, Listener and onAborted each grew by 17.](/fastify-abort-signal-leak.svg)

## Remove the listener

Remove the listener when the server closes:

```js
signal.addEventListener('abort', onAborted, { once: true })
// [!code ++:4]
this.onClose((instance, done) => {
  signal.removeEventListener('abort', onAborted)
  done()
})
```

This fix is not part of Fastify yet.

The option `{ once: true }` is not enough. It removes the listener after the signal aborts, and a shutdown signal usually doesn't abort until the application exits.

In an async function, use `finally`, which also runs when the work fails:

```ts
signal.addEventListener('abort', onAbort)
try {
  return await work()
} finally {
  signal.removeEventListener('abort', onAbort)
}
```

## Commonly missed cases

Most of the leaking code I looked at did remove the listener, but not when:

- the operation failed before it started
- the response was empty, so its `end` event never came
- the consumer stopped reading halfway
- the caller cancelled early
- a server was closed without aborting the signal

## Measure the leak

[vscode-memory-leak-finder](https://github.com/SimonSiefke/vscode-memory-leak-finder) runs a scenario 17 times and compares the heap snapshots from before and after. I built it to find memory leaks in VS Code, where it has led to more than 200 merged fixes. It also measures Node.js, npm packages and Electron apps.

A scenario for the example above exports a `run` function:

```ts
const shutdown = new AbortController()

export const run = async () => {
  const app = fastify()
  await app.listen({ port: 0, signal: shutdown.signal })
  await app.close()
}
```

The result lists what grew, and where it was created. This is an excerpt, measured with Fastify 5.12.10 and Node.js 25.8.1:

```json
{
  "isLeak": true,
  "namedFunctionCount3": [
    { "count": 23, "delta": 17, "name": "Server", "sourceLocation": "node:_http_server:573:15" },
    { "count": 23, "delta": 17, "name": "Listener", "sourceLocation": "node:internal/event_target:459:13" },
    { "count": 22, "delta": 17, "name": "onAborted", "sourceLocation": "fastify/lib/server.js:52:26" }
  ]
}
```

Each run leaves one server and its `onAborted` listener behind. After the fix, the list is empty.

The number 17 is arbitrary, but it stands out. When something runs 17 times and leaves exactly 17 more objects of a kind behind, that is unlikely to be a coincidence. It can still be a cache that stops growing later, so confirm a leak with more runs.

## Find leaks with an AI agent

An agent can write the scenarios for you:

> Use vscode-memory-leak-finder to find and fix memory leaks in this repository.

It reads the code, writes scenarios for suspicious places, measures them, fixes the leaks and measures again. The measurement matters most. Without it, the agent can only say that code looks like a leak. With it, a fix that doesn't work still shows `"delta": 17`.

Agents also don't mind writing many scenarios. The latest batch has 4,776 for npm packages, and 166 of them grew. Many of those share a cause, and some are caches with a limit, so review the results and the fixes.

Chrome DevTools and memlab can find memory leaks too. This tool is built for short results, as JSON for agents and as charts for people. It is also fast. Comparing two generated 61 MB heap snapshots takes about 1.3 seconds and 310 MB of memory on my machine.

## Try it

This runs a scenario that leaks on purpose:

```sh
git clone https://github.com/SimonSiefke/vscode-memory-leak-finder.git
cd vscode-memory-leak-finder
npm run install:ci
npm run e2e:node -- --only control-retained-function
```

Then point your agent at the checkout and at a repository you care about.
