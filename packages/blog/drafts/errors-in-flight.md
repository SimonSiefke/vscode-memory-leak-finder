---
title: "The request that failed to leave the queue"
description: "A single rejected promise explains why an activity indicator keeps spinning and a set keeps growing."
date: "2026-12-27"
tags: ["JavaScript", "Errors"]
---

The status bar says “1 request in progress”. The network panel is empty. You retry the operation and it succeeds. The status bar still says one.

Here’s a small version of that status bar.

```js
const active = new Set()

async function load(url) {
  const request = { url }
  active.add(request)
  const response = await fetch(url)
  const result = await response.json()
  active.delete(request)
  return result
}
```

A successful retry creates a new object. Deleting it from the set leaves the old one exactly where it was, even if the URLs match.

![For success, failure, success and failure, the active count after each request is 0, 1, 1, 2. A finally block keeps it at zero.](./images/errors-in-flight.svg)

## Break the second await

There’s no need to interrupt a connection to test this. Ask `fetch` for a data URL with an incomplete JSON document. The response arrives successfully. Reading it as JSON fails.

```js
for (const body of ['{}', '{', '{}', '{']) {
  try {
    await load('data:application/json,' + encodeURIComponent(body))
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }
  console.log(active.size)
}
```

That sequence prints `0, 1, 1, 2`. With a little instrumentation you can now reproduce a leak that would depend on the error rate in production.

## Keep the request active through parsing

Replace the three lines after `active.add(request)` and the return with this block.

```js
try {
  const response = await fetch(url)
  return await response.json()
} finally {
  active.delete(request)
}
```

The second `await` matters here. With `return response.json()` the function would start parsing, run the cleanup and let the caller wait for the result. A slow parse would disappear from the status bar too soon.

Run the four requests again with a fresh set. They now finish at zero. To check for **early** removal too, pause the body read and assert that the set still contains one request while parsing is pending.
