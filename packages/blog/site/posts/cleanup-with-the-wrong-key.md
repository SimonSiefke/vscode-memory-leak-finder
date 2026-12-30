---
title: Cleanup with the wrong key
description: Map.delete() doesn't report a missing key. Four leaks in VS Code where the cleanup ran but removed nothing.
date: 2026-12-30
rank: 13
tags: [VS Code, Collections]
---

Some leaks have cleanup code that runs at the right time and does nothing. `Map.prototype.delete()` returns `false` when the key doesn't exist, and nobody checks the result.

## A key with two parts

Extensions can register providers that visualize debug data. The map uses the extension ID and the provider ID as key. The cleanup used the provider ID alone:

```ts
const key = `${extensionId}-${id}`
this.providers.set(key, provider)
return toDisposable(() => {
  this.providers.delete(id) // [!code --]
  this.providers.delete(key) // [!code ++]
})
```

<KeyLookup />

Both variables are strings, so TypeScript accepts either one. After 37 registrations and disposals, 37 providers were left ([#340046](https://github.com/microsoft/vscode/pull/340046)).

## Other forms

**The wrong level of a nested map.** Terminal profiles are stored in a map per extension. The cleanup removed the profile ID from the outer map, which has extension IDs as keys ([#334100](https://github.com/microsoft/vscode/pull/334100)).

**The wrong ID of a request.** Text that is dropped into an editor has a request ID and a cache ID. Both are numbers. The release call sent the request ID, and the cache expected the cache ID ([#336025](https://github.com/microsoft/vscode/pull/336025)).

**A key that changed in the meantime.** The word highlighter used the current file of the editor to find its entry. When the editor switches to another file, the current file is already the new one ([#346673](https://github.com/microsoft/vscode/pull/346673)).

## Avoid the second lookup

The cleanup is safer if it doesn't have to compute the key again. Compute the key once and use the same constant for both calls, as in the fix above.

For IDs, distinct types let the compiler find the mistake:

```ts
type RequestId = number & { readonly brand: 'RequestId' }
type CacheId = number & { readonly brand: 'CacheId' }

declare function releaseEdits(id: CacheId): void
declare const requestId: RequestId

releaseEdits(requestId) // error
```

A regression test should check the size of the collection after cleanup. A test that only checks whether the cleanup function was called passes with the wrong key.
