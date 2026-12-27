---
title: "The browser tab that arrived after it closed"
description: "Check the identities of Electron WebContents when creating and closing a view overlap."
date: "2026-12-27"
tags: ["Electron", "VS Code"]
---

Click to open a browser tab and close it before the page appears. The tab strip goes back to where it started. Somewhere in the main process, work to create the browser may still be finishing.

A test that counts tabs at this point can pass a little too quickly.

## Give each browser an identity

Suppose an Electron application starts with one reusable `WebContents`, ID 7. After an open and close cycle you take two more readings.

![Example timeline. ID 7 predates the test, 12 disappears between samples, 13 survives both checks and 14 arrives late.](./images/closing-a-tab.svg)

At 250 ms there are three IDs, 7, 12 and 13. At one second there are still three, 7, 13 and 14. The total is unchanged. One browser disappeared and another one arrived.

ID 13 is the interesting survivor. It was absent at baseline and present at both checks. ID 14 deserves another look too, since it arrived too late to make the first sample. The numbers here are an example you can work through by hand.

## Run the close during creation

The [integrated browser scenario](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/e2e/src/integrated-browser-close-during-creation.ts) waits for the test extension to report completion. Selecting a command from the picker alone wouldn’t tell us when its callback finished.

```sh
node packages/cli/bin/test.js --measure-node \
  --measure web-contents-survivors \
  --only '^integrated-browser-close-during-creation.ts' \
  --enable-extensions --run-skipped-tests-anyway --runs 3
```

The [main-process tracker](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/docs/site/measures/web-contents-survivors.md) records new IDs, their types and the last known owner window. It can do that without keeping the contents alive or saving the URLs you opened.

## Try a fourth visit

A reusable browser might survive every check and still be doing useful work. On the next visit, do you get the same ID back? Or does the previous ID stay alive while a fresh one takes its place?

If every visit leaves another browser behind, check the code that receives the result of creation. It needs a plan for what to do when the tab that requested it has already gone away.
