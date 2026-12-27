---
title: "One open file, three missing releases"
description: "Why counting text models can miss a leak in an editor that opens the same file repeatedly."
date: "2026-12-27"
tags: ["VS Code", "Reference counting"]
---

Imagine a file open in a regular editor. Now compare it with another version, close the diff and repeat that three times.

How many copies of the original text would you expect to see? One seems reasonable. That answer can stay perfectly stable while the diff editor forgets to release a reference every time.

## Count the receipts

Here’s a simplified consumer of a text model resolver.

```js
async function getTitle(resolver, uri) {
  const ref = await resolver.createModelReference(uri)
  return ref.object.textEditorModel.getLineContent(1)
}
```

Every call acquires a reference. Several references can point to the same underlying model. The regular editor already has a reason to keep that model alive, so looking for extra model instances won’t help much.

![Worked example with a persistent editor. After three visits there is still one model but the helper has three outstanding references.](./images/one-model-many-references.svg)

The title is a string. Once you have it, the helper can let go of its reference immediately.

```js
async function getTitle(resolver, uri) {
  const ref = await resolver.createModelReference(uri)
  try {
    return ref.object.textEditorModel.getLineContent(1)
  } finally {
    ref.dispose()
  }
}
```

## Try a real editor lifecycle

The [diff editor scenario](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/e2e/src/diff-editor-lifecycle-churn.ts) verifies the text on both sides and closes the editors in a `finally` block. Run it against an unbundled development build.

```sh
node packages/cli/bin/test.js \
  --vscode-path /path/to/vscode/scripts/code.sh \
  --only '^diff-editor-lifecycle-churn.ts' \
  --run-skipped-tests-anyway --measure-after \
  --measure model-reference-balance --runs 3
```

First check that the [probe](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/docs/site/measures/model-reference-balance.md) saw acquisitions. Zero acquired and zero released tells you very little. Then look for outstanding IDs from the same caller after each close.

The diagram is a worked example. The real scenario can have legitimate owners and asynchronous model destruction. The useful question for each outstanding ID is quite concrete. Which piece of code received that particular reference, and when was it supposed to give it back?
