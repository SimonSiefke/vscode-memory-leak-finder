---
title: Finding memory leaks with AI agents
description: How agents write scenarios, measure them and prepare fixes for VS Code, with the merge history and work times of the pull requests.
date: 2026-12-30
rank: 7
tags: [AI, Workflow]
---

An agent that reads code finds many things that look like memory leaks. Some of them are caches, and some are never executed. The workflow for VS Code therefore has one rule. A leak counts only after a measurement shows it.

## The loop

1. **Choose an area.** The agent looks for a long-lived object that collects things, or for a cleanup path that only runs on success.
2. **Write a scenario.** It performs the action and undoes it completely. An example is to open a notebook and close it again.
3. **Measure.** The memory leak finder runs the scenario 17 or 37 times and [counts the objects](./counting-objects-in-heap-snapshots) before and after.
4. **Find the reference.** The agent follows the [retaining path](./retaining-paths-in-heap-snapshots) to the line that should have released the object.
5. **Fix and measure again.** The same scenario runs against the changed code. The row has to disappear from the result.
6. **Review.** The pull request starts as a draft in a fork. It usually contains both measurements and a video of the scenario.

Steps 3 and 5 matter most. Without them, the agent only has its own reading of the code.

## Merged fixes

<Columns
  title="Merged leak fixes per month"
  axis="Month"
  unit="Merged"
  :ticks="['2025-07', '2026-01', '2026-07']"
  :items="[
    ['2025-07', 4], ['2025-08', 3], ['2025-09', 4], ['2025-10', 7], ['2025-11', 11], ['2025-12', 17],
    ['2026-01', 9], ['2026-02', 1], ['2026-03', 1], ['2026-04', 0], ['2026-05', 8], ['2026-06', 4],
    ['2026-07', 12], ['2026-08', 16], ['2026-09', 44], ['2026-10', 18], ['2026-11', 17], ['2026-12', 12],
  ]"
/>

Of 240 pull requests with "leak" in the title, 210 were merged, 10 were closed and 20 were open on December 30, 2026. Half of the merged ones were merged within 2.9 days.

57 of the merged pull requests contain an AI disclosure. The first of these was merged in September 2026. Earlier descriptions don't have this line, so the chart can't separate fixes with and without AI.

## Work time

50 pull requests also contain the work time of the agent. The median is 22 minutes.

<Columns
  title="Work time of the agent per pull request"
  axis="Minutes"
  unit="Pull requests"
  :ticks="['0–9', '10–19', '20–29', '30–39', '40–49', '50–59']"
  :items="[['0–9', 6], ['10–19', 12], ['20–29', 18], ['30–39', 6], ['40–49', 5], ['50–59', 3]]"
/>

The number doesn't include the time to review the change, and it only covers work that ended in a merged fix.

## What the numbers in a pull request are for

A reviewer has to decide whether a change is correct and whether it is worth merging. "This listener may leak" answers neither question. "37 old channels remain after 37 cycles, and none remain with this change" answers the second one, and the reviewer can concentrate on the first.

Growth that remains after the fix belongs in the description too. Many of the pull requests list unrelated rows that still grow.

## Try it

The workflow is available as a [skill for coding agents](https://github.com/SimonSiefke/vscode-memory-leak-finder/tree/main/skills/find-memory-leaks):

```sh
npx skills add SimonSiefke/vscode-memory-leak-finder
```

With the skill installed, ask the agent to find memory leaks in a repository. It works for npm packages, Node.js and browser libraries as well as VS Code.
