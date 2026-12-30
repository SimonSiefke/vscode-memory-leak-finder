# Pull requests for leak fixes

## Before opening one

- Read the repository's `CONTRIBUTING.md`, its pull request template and its policy on AI-written contributions. If it
  doesn't accept them, don't open one. Tell the user instead.
- Search for an existing issue or pull request about the same leak.
- One leak per pull request. Don't add unrelated changes.
- Drafts go to the user's fork, against the fork's own default branch, unless the user asked for the original
  repository. `gh pr create --draft --repo <user>/<repo> --base <default branch>` avoids the wrong target, because `gh`
  otherwise prefers the original repository.
- Before anything goes to an original repository, the user has read the change. Open a few at most per repository, and
  wait for the maintainers' answer before sending more.

## Title and branch

`fix: memory leak in <component>` and `fix/memory-leak-<component>`, unless the repository has other conventions.

## Description

Short sentences in plain words. Name the real objects and events, and don't repeat yourself between the sections.

```markdown
### Details

<What is added or created, and which event should have removed it but doesn't.>

### Change

<What the fix does, and what stays the same.>

### Before

When <scenario> 17 times, one <object> stays in memory per run:

<chart>

### After

No more leak detected.

### Additional details

<Test script that shows the leak, and how it was measured.>

<sub>AI disclosure: Model: <model>. Worktime: <minutes> min</sub>
```

- Example for Details: "`inject({ signal })` adds an abort listener to the signal. When the same signal is used for many
  requests, every finished request stays in memory."
- If rows remain after the fix, write what remains instead of "No more leak detected".
- Say when the leak needs special circumstances, such as a signal that lives as long as the application.
- Fill in the disclosure with the model that did the work and an honest time. Leave out what you don't know.

## Chart

`npm run build-charts` turns the results into SVG files in `.vscode-charts`. Create the chart from the run before the
fix, before another run replaces the result. GitHub needs an uploaded image: if you can't upload files, put the growing
functions and their deltas in a table, and tell the user where the SVG file is.
