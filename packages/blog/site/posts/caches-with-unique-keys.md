---
title: Caches with unique keys
description: A cache only helps if keys repeat. Four small caches in VS Code that stored keys which were never used again.
date: 2026-12-30
rank: 19
tags: [VS Code, Caches]
---

A cache without a size limit works if the number of different keys is small. File extensions and theme colors are such keys. A generated ID is not. Each new ID adds an entry, and nobody will ask for it again.

## A pattern per input field

The search field in the settings editor is a small code editor. Each instance has its own model, with a counter in its name. It registered a completion provider for exactly this name:

```ts
languageFeatures.completionProvider.register({ scheme: 'searchinput', pattern: `**/${model.path}` }, provider)
```

VS Code compiles glob patterns and stores them in a global cache. That is useful for patterns such as `**/*.json`. Here the cache received a new key for each opened settings editor, such as `default:**/searchinput12_false_false`. Opening and closing Settings 37 times left 37 compiled patterns.

The fix registers the provider for the scheme only, which is the same for all instances. The provider then compares the complete URI in code and returns early for other models ([#340913](https://github.com/microsoft/vscode/pull/340913)).

The cache itself was not changed. The caller was the better place, because no other caller creates unique patterns.

## More examples

**Values that are the default.** The menu service stored whether a command is hidden. 1,052 entries said `false`, which is also the result for a missing entry. Now only `true` is stored ([#348413](https://github.com/microsoft/vscode/pull/348413)).

**Empty containers.** Markers are stored in a map of maps. Removing the last marker of a file left the empty inner map and its key ([#346501](https://github.com/microsoft/vscode/pull/346501)).

**Data that nobody reads.** The keyboard shortcuts editor remembered each search without results in an array. No code read the array. The fix deletes four lines ([#346268](https://github.com/microsoft/vscode/pull/346268)).

## Are these worth fixing?

The amounts are small. 17 stale command keys in the menu service used 1,020 bytes. No user will notice that.

There are two other reasons. Stale keys can lead to wrong results when a name is used again. They also add noise to each measurement, and a larger leak is easier to see when nothing else grows.

## Questions for a new cache

- How many different keys can exist after a day of use?
- Which event makes a key useless, and does that event remove the entry?
- Can the key be an object? Then a `WeakMap` removes the entry together with the object.
