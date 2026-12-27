---
title: "You might be looking at the wrong VS Code heap"
description: "Follow one HTML completion from the editor to the process that computes it."
date: "2026-12-27"
tags: ["VS Code", "Language servers"]
---

Type `<spa` in an HTML file. VS Code offers `span`. You can see the suggestion in the editor, so the renderer seems like a sensible place to start looking for memory left behind by repeated completions.

Suppose the renderer releases the suggestions every time. What does that tell you about the HTML documents cached by the language server?

Very little. They can live in another process entirely.

![The renderer shows the suggestion, the extension host connects the language client, and a separate HTML server computes completions. Each has a separate heap.](./images/wrong-heap.svg)

## Make sure the request happened

The [HTML completion test](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/e2e/src/html-completion.ts) opens `index.html`, puts the cursor after `<spa` and checks for the `span` suggestion. Then it closes the list, clears the document, types the same text and resets the cursor.

That assertion matters. A broken setup that never activates the provider could produce a wonderfully flat graph.

## Change only the process

On Linux, run this from a checkout of Memory Leak Finder with the dependencies installed and a desktop session available.

```sh
node packages/cli/bin/test.js --only html-completion \
  --run-skipped-tests-anyway --enable-extensions \
  --inspect-process htmlServerMain \
  --measure named-function-count3 --measure-after \
  --runs 17 --workers 1
```

The [runner](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/README.md#language-server-processes) checks that the process belongs to the VS Code instance under test and verifies the inspector’s process ID. Activate the server during setup or warmup so it exists when the baseline is taken.

Run the same command with `--inspect-extensions` in place of `--inspect-process htmlServerMain` to sample the extension host. Remove the process selector for the renderer.

## Compare the owners

A growing list of UI callbacks suggests a different investigation from a growing document cache in the server. Look for an owner in each process where the count grows. The objects on either side of a message can have different lifetimes.

One last variation is worth trying. This test reuses the same file. If you suspect a cache keyed by URI, repeat with different filenames. You can be in exactly the right process and still hit the same cache entry seventeen times.
