---
title: "What happens to the loser of Promise.race?"
description: "Race 3,000 operations against the same shutdown promise, then count the promises that survive."
date: "2026-12-27"
tags: ["Node.js", "Promises"]
---

A worker should stop when the application shuts down. So each time the worker waits for a job, it also waits for shutdown.

```js
const job = await Promise.race([nextJob(), shutdown])
```

Most of the time the job wins. How many times does the application need to shut down to clean up after 3,000 jobs?

Once. The interesting part is what happens **before** shutdown.

## Give the winner no work to do

Save this as `race.mjs` and run it with Node.js. The number zero stands in for a job that’s ready immediately. That leaves no queue, network requests or timers to investigate.

```js
import { queryObjects } from 'node:v8'

const { promise: stop, resolve } = Promise.withResolvers()
const count = () => queryObjects(Promise)
await Promise.race([0, Promise.resolve()])
const start = count()

for (let i = 1; i <= 3000; i++) {
  await Promise.race([0, stop])
  if (i % 1000 === 0) console.log(count() - start)
}

resolve()
await new Promise(setImmediate)
console.log(count() - start)
```

![Live promises above baseline in Node.js 26.14.0 rose to 1,000, 2,000 and 3,000, then fell to zero after stop resolved.](./images/racing-a-promise.svg)

On Node.js 26.14.0, [queryObjects](https://nodejs.org/api/v8.html#v8queryobjectsctor-options) counted one extra promise per race. The exact count can vary with the engine. The final drop gives us a good place to look.

## One long list of losers

Each race registers reactions on `stop`. Winning the race settles its result. The pending `stop` promise still has [handlers to call](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/then#description) when it eventually settles. Keeping that one promise reachable lets the list grow for the entire uptime of the worker.

If the queue supports cancellation, pass a shutdown signal into `nextJob({ signal })`. The queue can remove its waiting reader and abort listener when either outcome occurs. If you own the queue, another option is to close it once on shutdown and have the loop read until it’s closed.

Try the count again while the worker is still running. Waiting for shutdown before measuring would have given the original loop a perfect score.
