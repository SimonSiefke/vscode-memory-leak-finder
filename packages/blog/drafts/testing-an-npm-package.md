---
title: "How to test an npm package for leaks"
description: "Give a WebSocket two different endings and check what survives each one in a fresh process."
date: "2026-12-27"
tags: ["Node.js", "npm"]
---

There are at least two ways to finish a WebSocket connection. Ask the other side to close it nicely, or terminate it. If you only test the first one, you’ll miss the cleanup code that runs when the second one interrupts it.

The [ws scenarios](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/node-e2e/scenarios/npm/ws.ts) in Memory Leak Finder give us a small experiment. Both clients connect to a local server. One calls `close()` and one calls `terminate()`. Both wait for the close event.

## Run one ending per process

From a checkout with the repository dependencies installed, run this command. The first run installs the pinned package in a local cache.

```sh
npm run e2e:node -- \
  --only '^npm-ws/plain-client-(close|terminate)$' \
  --group 1 --runs 17
```

![Two independent runs. Each takes a baseline after five warmups and compares it with a snapshot after seventeen more connections. Both reported zero growing groups.](./images/testing-an-npm-package.svg)

On Linux with Node.js 26.14.0 and `ws` 8.23.4, both scenarios reported an empty `namedFunctionCount3` array. That’s a pleasantly boring result. It also has a fairly narrow meaning.

## What could have escaped?

The runner warms up five times before taking the first snapshot. The default comparison looks for function or constructor counts that grow by at least the number of measured cycles. A server retaining one callback per connection is a good candidate. A server retaining one per ten connections could slip through.

`--group 1` isolates each ending. Otherwise a batch can hide growth if another scenario happens to release the same kind of object.

## Change the timing

Try `--only '^npm-ws/plain-client-terminate-pending-send$'`. That client queues twenty sends before terminating. Now the implementation also has to deal with callbacks waiting for writes.

If a row grows, repeat with more cycles, keep the snapshots with `--keep-snapshots` and follow a surviving object back to its owner. Check the test server too. A growing list of clients in your own fixture can make a very convincing bug report against someone else’s package.
