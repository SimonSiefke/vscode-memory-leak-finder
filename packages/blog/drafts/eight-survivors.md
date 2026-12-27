---
title: "Three heaps, eight survivors each"
description: "A growing list, a one-time cache and a rolling history end with the same count. Their ages tell them apart."
date: "2026-12-27"
tags: ["V8", "Diagnostics"]
---

You’ve taken two heap snapshots, seventeen actions apart. There are eight new functions from one source location. Is that a leak?

Here are three ways to get exactly that result.

- Save one function every second action.
- Create eight functions the first time the action runs.
- Create one function on each action and keep the latest eight.

You can try all three at once with a [small fixture](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/memory-leak-finder/test/fixtures/survivors-by-run.mjs) in Memory Leak Finder.

```sh
node packages/memory-leak-finder/test/fixtures/survivors-by-run.mjs
```

## Ask when each survivor first appeared

Take snapshots at the start and after actions 1, 5, 9, 13 and 17. At the end, pick out the objects that are still alive and absent from the baseline. Use their V8 IDs to look back through the snapshots.

![Survivors by first observed interval. Periodic retention gives 0, 2, 2, 2, 2. One-time allocation gives 8, 0, 0, 0, 0. Rolling history gives 0, 0, 0, 4, 4.](./images/eight-survivors.svg)

Each row adds up to eight. Read the bottom row from the right. Four functions first appeared in the last interval, four in the one before. Everything older has gone away.

The middle row looks like the opposite. Its eight functions have been there since the first action. Nothing created later has joined them.

## Which one would you run again?

I’d start with the top row. Every complete four-action interval contributed two more functions, and even the oldest pair is still alive. At that rate another sixteen actions should add eight more. The other two examples should finish at eight again.

This is why the [survivors-by-run measure](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/docs/site/measures/survivors-by-run.md) reports intervals. A rule that expects at least one new object per action would miss the first case entirely.

There’s still a question for the owner of the list. Is there a limit at sixteen, a hundred or a thousand? The chart suggests the next experiment. Checking the code tells you whether the list is ever trimmed.
