---
title: Concurrent loads and object URLs
description: Two requests for the same image created two object URLs, and only one was revoked. How to make an async cache safe.
date: 2026-12-30
rank: 14
tags: [Browser, Async]
---

`URL.createObjectURL(blob)` returns a URL for a blob. The browser keeps the blob in memory until the page calls `URL.revokeObjectURL(url)` or is closed.

The image carousel in VS Code stores these URLs in a cache and revokes them when the editor closes. In simplified code:

```js
async function loadUrl(image) {
  const cached = cache.get(image.id)
  if (cached) {
    return cached
  }
  const data = await readImage(image)
  const url = URL.createObjectURL(new Blob([data]))
  cache.set(image.id, url)
  return url
}
```

The large image and its thumbnail call this function at the same time.

<Timeline
  title="Two loads of the same image"
  :variants="[
    {
      name: 'Check once',
      lanes: [
        { name: 'Large image', spans: [{ from: 0, to: 45, kind: 'work' }] },
        { name: 'Thumbnail', spans: [{ from: 5, to: 60, kind: 'work' }] },
        { name: 'First URL', spans: [{ from: 45, to: 100, kind: 'leak', label: 'never revoked' }] },
        { name: 'Second URL', spans: [{ from: 60, to: 85, kind: 'ok' }] },
      ],
      steps: [
        { at: 5, lane: 1, text: 'Both loads find an empty cache.' },
        { at: 45, lane: 2, text: 'The first load stores its URL.' },
        { at: 60, lane: 3, text: 'The second load replaces it. The first URL is no longer in the cache.' },
        { at: 85, lane: 3, text: 'The editor closes and revokes the URL in the cache.' },
      ],
    },
    {
      name: 'Check again',
      lanes: [
        { name: 'Large image', spans: [{ from: 0, to: 45, kind: 'work' }] },
        { name: 'Thumbnail', spans: [{ from: 5, to: 60, kind: 'work' }] },
        { name: 'First URL', spans: [{ from: 45, to: 85, kind: 'ok' }] },
      ],
      steps: [
        { at: 5, lane: 1, text: 'Both loads find an empty cache.' },
        { at: 45, lane: 2, text: 'The first load stores its URL.' },
        { at: 60, lane: 1, text: 'The second load finds the URL and uses it.' },
        { at: 85, lane: 2, text: 'The editor closes and revokes the URL.' },
      ],
    },
  ]"
/>

## Check again after the await

```js
const data = await readImage(image)
const url = URL.createObjectURL(new Blob([data])) // [!code --]
const url = cache.get(image.id) ?? URL.createObjectURL(new Blob([data])) // [!code ++]
cache.set(image.id, url)
```

There is no `await` between the second check and `cache.set()`, so another load can't run in between.

In 37 runs of the original code, 114 URLs were created and 39 were never revoked. With the fix, 75 were created and all of them were revoked.

[#333981](https://github.com/microsoft/vscode/pull/333981) also handles an editor that closes during a load. Otherwise the load would store a new URL after the cache was cleared.

## Cache the promise

An alternative is to store the promise instead of the result. The second caller then waits for the first load, and the image is read once:

```js
function loadUrl(image) {
  let promise = cache.get(image.id)
  if (!promise) {
    promise = createUrl(image)
    cache.set(image.id, promise)
  }
  return promise
}
```

This version needs two additions. Remove the entry if the promise rejects, or the error stays in the cache. On cleanup, await each promise before revoking its URL.
