---
title: Memory leaks from abort signals, and how to find them by asking AI
description: A long-lived AbortSignal keeps every listener you forget to remove. How that leak works, how to fix it, and how an AI agent can find it for you.
date: 2026-12-22
tags: [AbortSignal, AI]
---

An `AbortSignal` is a convenient way to cancel things. It is also a convenient way to leak memory. While checking widely used open source projects over the last few days, I found the same mistake seven times: an `abort` listener that is added, but not always removed.

I didn't find them by reading code. I asked an AI agent to look for memory leaks, and gave it a tool to measure them.

## The leak

Here is a job that stops when the application shuts down:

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

The job is stopped and nothing uses it anymore, but it stays in memory. The signal keeps the listener, the listener keeps `this`, and `this` keeps the buffer. `shutdown` lives as long as the application, so every job does too.

If the signal only lives as long as the job, there is no problem, because both are collected together. The leak needs a signal that outlives the work, such as one shutdown signal for a whole server.

On a server, this can add up with every request until the process runs out of memory. In an Electron app or a single-page app, memory slowly grows the longer the window stays open.

## `once: true` doesn't fix it

This looks like it should help:

```ts
signal.addEventListener('abort', () => this.stop(), { once: true })
```

But `once` removes the listener after the event has fired. A shutdown signal usually doesn't fire until the very end, so until then every listener stays. I measured this version too, and it leaks just the same.

## The fix

Remove the listener when the work is done:

```ts
class Job {
  buffer = new Uint8Array(1024)
  signal: AbortSignal

  constructor(signal: AbortSignal) {
    this.signal = signal
    signal.addEventListener('abort', () => this.stop()) // [!code --]
    signal.addEventListener('abort', this.stop) // [!code ++]
  }

  stop = () => {
    this.signal.removeEventListener('abort', this.stop) // [!code ++]
    this.buffer.fill(0)
  }
}
```

For async functions, `finally` is a good place for it:

```ts
signal.addEventListener('abort', onAbort, { once: true })
try {
  return await work()
} finally {
  signal.removeEventListener('abort', onAbort)
}
```

## It's usually the unusual path

Most of the code I looked at did remove the listener, just not every time. The cleanup was missing when:

- the operation failed before it really started
- the response was empty, so the "end" event that triggers the cleanup never came
- the consumer stopped reading halfway
- the caller cancelled early, and only some of the listeners were removed
- a server was closed normally instead of being aborted

These are easy to miss in a code review, because the cleanup code is right there. You have to ask when it _doesn't_ run.

I'm not naming the projects yet, because I haven't sent them the fixes.

## Measuring it

I've been building [vscode-memory-leak-finder](https://github.com/SimonSiefke/vscode-memory-leak-finder), originally to find memory leaks in VS Code, where it has led to more than 200 merged fixes. It can now also measure Node.js, npm packages and Electron apps.

The idea is simple: do something 17 times, take a heap snapshot before and after, and compare them. For the job above, a scenario is a small file that exports a `run` function:

```ts
export const run = () => {
  const job = new Job(shutdown.signal)
  job.stop()
}
```

And this is the result:

```json
{
  "isLeak": true,
  "namedFunctionCount3": [
    {
      "count": 23,
      "delta": 17,
      "name": "Listener",
      "sourceLocation": "node:internal/event_target:459:13"
    },
    {
      "count": 23,
      "delta": 17,
      "name": "Job",
      "sourceLocation": "scenarios/blog-leak.ts:5:13"
    },
    {
      "count": 22,
      "delta": 17,
      "name": "anonymous",
      "sourceLocation": "scenarios/blog-leak.ts:6:37"
    }
  ]
}
```

One listener, one job and one arrow function per run, with the line that created them. With the fix, the list is empty.

There are many measures, for arrays, strings, promises, DOM nodes and more. `namedFunctionCount3`, which counts functions and classes by name and location, is the one I find most useful.

### Why 17?

There's nothing magic about 17. It just stands out. If something grows by 10, that could be anything. If you do something 17 times and exactly 17 more objects exist afterwards, that's probably not a coincidence.

It still isn't proof. A cache can grow by 17 as well, and stop later. So it's worth running the scenario again with more runs, or confirming the leak with a separate script.

## Asking AI to do it

Writing scenarios used to be the slow part. Now I mostly ask:

> Use vscode-memory-leak-finder to find and fix memory leaks in this repository.

The agent then goes through the same steps I would:

1. Read the code and look for suspicious places.
2. Write scenarios for them, including the unusual paths.
3. Run them and see what grows.
4. Fix the leak, and measure again.
5. Prepare a pull request with the results before and after.

This works well because the agent doesn't have to guess. Without a measurement, it can only say that some code _looks_ like a leak. With one, a wrong idea shows up as a clean result, and a fix that doesn't work still shows `"delta": 17`.

It also has more patience than I do. Nobody wants to write a test for every way a request can be cancelled, but an agent will. The latest batch was 4,776 scenarios for npm packages. 166 of them grew, though many of those share a cause, and some are just caches with a limit.

You still need to review the result. Some growth is intended, and a fix can change behavior.

## Other tools

Chrome DevTools and memlab can find memory leaks too, and if you already use them, that's fine. What I like about this one:

- **The output is small.** You get a short list of what grew and where, as JSON for an agent or as a red and black chart for a human, instead of a whole heap snapshot to click through.
- **It's fast.** A lot of time went into the heap snapshot parser. On my machine, comparing two generated 61 MB snapshots takes about 1.3 seconds and 310 MB of memory.
- **It has many measures**, for the leaks that don't show up as functions.

## Try it

```sh
git clone https://github.com/SimonSiefke/vscode-memory-leak-finder.git
cd vscode-memory-leak-finder
npm run install:ci
npm run e2e:node -- --only control-retained-function
```

The last command runs a scenario that leaks on purpose, so you can see what a leak looks like. After that, point your agent at the checkout and a repository you care about.

And if you only want to check one thing today, search your code for `addEventListener('abort'`, and look for the path where the listener isn't removed.
