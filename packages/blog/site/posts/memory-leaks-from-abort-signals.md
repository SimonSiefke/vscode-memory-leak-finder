---
title: Memory leaks from abort signals
description: How abort listeners on a long-lived AbortSignal retain memory, how to remove them, and how to find these leaks with an AI agent.
date: 2026-12-22
tags: [AbortSignal, AI]
---

An `AbortSignal` is a convenient way to cancel things. It is also a convenient way to leak memory. The same mistake can be found in many projects: an `abort` listener that is added, but not always removed.

## Example

This job stops when the application shuts down:

```ts
const shutdown = new AbortController()

class Job {
  buffer = new Uint8Array(1024)

  constructor(signal: AbortSignal) {
    signal.addEventListener('abort', () => this.stop())
  }

  stop() {
    this.buffer.fill(0)
  }
}

const job = new Job(shutdown.signal)
job.stop()
```

The job has stopped, but it stays in memory. The signal keeps the listener, the listener keeps the job, and the job keeps its buffer. `shutdown` lives as long as the application, so every job does too.

On a server, this can add up with every request until the process runs out of memory. In an Electron app or a single-page app, memory grows the longer the window stays open.

A signal that is only used for one job is not a problem, because the signal and the job are collected together.

## Remove the listener

Remove the listener when the work is done:

```ts
class Job {
  buffer = new Uint8Array(1024)
  signal: AbortSignal // [!code ++]

  constructor(signal: AbortSignal) {
    signal.addEventListener('abort', () => this.stop()) // [!code --]
    this.signal = signal // [!code ++]
    signal.addEventListener('abort', this.stop) // [!code ++]
  }

  stop() { // [!code --]
  stop = () => { // [!code ++]
    this.signal.removeEventListener('abort', this.stop) // [!code ++]
    this.buffer.fill(0)
  }
}
```

In an async function, use `finally`:

```ts
signal.addEventListener('abort', onAbort)
try {
  return await work()
} finally {
  signal.removeEventListener('abort', onAbort)
}
```

The option `{ once: true }` is not enough. It removes the listener after the signal aborts, and a shutdown signal usually doesn't abort until the application exits.

## Commonly missed cases

Most of the leaking code I looked at did remove the listener, but not when:

- the operation failed before it started
- the response was empty, so its `end` event never came
- the consumer stopped reading halfway
- the caller cancelled early
- a server was closed without aborting the signal

## Measure the leak

[vscode-memory-leak-finder](https://github.com/SimonSiefke/vscode-memory-leak-finder) runs a scenario 17 times and compares the heap snapshots from before and after. I built it to find memory leaks in VS Code, where it has led to more than 200 merged fixes. It also measures Node.js, npm packages and Electron apps.

A scenario for the job above exports a `run` function:

```ts
export const run = () => {
  const job = new Job(shutdown.signal)
  job.stop()
}
```

The result lists what grew, and where it was created:

```json
{
  "isLeak": true,
  "namedFunctionCount3": [
    { "count": 23, "delta": 17, "name": "Listener", "sourceLocation": "node:internal/event_target:459:13" },
    { "count": 23, "delta": 17, "name": "Job", "sourceLocation": "scenarios/blog-leak.ts:5:13" },
    { "count": 22, "delta": 17, "name": "anonymous", "sourceLocation": "scenarios/blog-leak.ts:6:37" }
  ]
}
```

After the fix, the list is empty.

The number 17 is arbitrary, but it stands out. When something runs 17 times and leaves exactly 17 more objects behind, that is unlikely to be a coincidence. It can still be a cache that stops growing later, so confirm a leak with more runs.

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
