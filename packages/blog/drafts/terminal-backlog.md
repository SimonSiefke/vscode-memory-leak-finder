---
title: "The terminal printed one line. Where did eight megabytes go?"
description: "A progress display can rewrite the same row thousands of times while output queues up behind it."
date: "2026-12-27"
tags: ["VS Code", "Performance"]
---

A progress bar that updates in place looks cheap. There’s barely anything to scroll back through. Try counting how much text the program wrote to produce that last line.

The [terminal flood test](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/e2e/src/terminal-write-a-lot-of-data.ts) does something like this inside a Node.js process.

```js
import { once } from 'node:events'

const frame = '\u001b[2K\r' + 'x'.repeat(4096)
for (let i = 0; i < 2048; i++) {
  if (!process.stdout.write(frame)) {
    await once(process.stdout, 'drain')
  }
}
```

That’s 8 MiB of `x` characters alone. The prefix asks the terminal to erase the current line and move back to the start. A long line can still wrap, but you get the idea. Counting visible lines is a poor way to estimate traffic.

![Illustrative queue. Output arrives faster than acknowledgments, the producer pauses, and the backlog drains after output stops.](./images/terminal-backlog.svg)

## Follow the acknowledgments

Output moves from the pseudo-terminal host to the renderer. The host tracks how much output is waiting for acknowledgment. When the backlog gets large, pausing the producer can be exactly the right response.

Try this with an unbundled VS Code development build and the local terminal host running when measurement starts.

```sh
node packages/cli/bin/test.js \
  --vscode-path /path/to/vscode/scripts/code.sh \
  --inspect-ptyhost --measure terminal-backpressure \
  --run-skipped-tests-anyway \
  --only '^terminal-write-a-lot-of-data.ts' --runs 1
```

Compare runs with the same output volume. The [collector](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/docs/site/measures/terminal-backpressure.md) counts JavaScript string units, so don’t read those numbers as bytes for arbitrary Unicode text.

## Send one more command

The test submits a second command that writes a tiny file. How long until the file appears? That delay includes the automation and polling, but it tells you something the peak queue size can’t. Can the user get work done after the flood?

If the backlog drains and the next command runs promptly, a large temporary peak makes sense. If the queue is empty and the next command still takes seconds, look beyond the output queue. An acknowledgment alone doesn’t tell you when the screen finished painting.
