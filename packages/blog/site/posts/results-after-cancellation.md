---
title: Results that arrive after cancellation
description: A canceled request can still fill a cache. How 37 canceled requests kept 740,000 bytes of semantic tokens.
date: 2026-12-30
rank: 5
tags: [VS Code, Async]
---

Cancellation in JavaScript is a request, not a guarantee. After a caller cancels, the other side can still finish its work and return a result.

VS Code asks extensions for semantic tokens, which are used to color code. The extension host caches each result and sends its cache ID to the editor. The editor uses the ID later to release the entry. In simplified code:

```js
async function provideTokens(document, signal) {
  const tokens = await provider.provideTokens(document, signal)
  const id = nextId++
  cache.set(id, tokens)
  return { id, tokens }
}
```

If the user keeps typing, the editor cancels the request and ignores what comes back. It never sees the ID, so it can't release the entry.

<CancelSim />

## Check again after the await

The fix is a check between the `await` and the first side effect:

```js
async function provideTokens(document, signal) {
  const tokens = await provider.provideTokens(document, signal)
  if (signal.aborted) return undefined // [!code ++]
  const id = nextId++
  cache.set(id, tokens)
  return { id, tokens }
}
```

A check at the start of the function doesn't help, because the request is canceled while the provider runs.

Before the fix, 37 canceled requests left 37 token buffers with 740,000 bytes in the cache. After the fix, the cache is empty.

There is a second gap. The request can also be canceled after the result was cached, while the response is on its way to the editor. For this case, the editor now reads the ID from a late response and releases the entry. [#336024](https://github.com/microsoft/vscode/pull/336024) contains both changes.

## The same pattern elsewhere

Signature help, workspace symbols, call hierarchy, type hierarchy and speech sessions had the same problem and needed the same check. In each case, a function awaited an extension and then stored the result.

To test for this leak, use a provider with a delay and cancel before it finishes. A test with a fast provider passes.
