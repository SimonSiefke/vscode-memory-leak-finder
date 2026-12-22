# Node.js e2e tests

Look for memory leaks in Node.js itself. Each scenario uses a Node.js API the way an application would, in a separate
Node.js process, and cleans up after itself. Anything that still grows is a possible leak in Node.js.

```sh
npm run e2e:node -- --only http2-matrix/plain-timeout-stream-client-session-destroy --check-leaks
```

These tests don't start VS Code and don't run in CI. Run them when needed, for example against a new Node.js version.

## Measure another Node.js version

The runner needs Node.js 24 or newer. `--node` selects the binary to measure, such as a nightly or a local build:

```sh
npm run e2e:node -- --node ~/node/out/Release/node --only '^net-matrix'
```

Scenarios report `SKIP` when the measured version doesn't support an API.

## Options

- `--only <patterns>`: comma-separated names or regular expressions. `--list` prints all names.
- `--runs <n>` and `--warmup <n>`: measured cycles (17) and cycles before the first snapshot (5).
- `--concurrency <n>`: processes running at the same time (3).
- `--shard <i>/<n>`: run one part of the scenarios.
- `--check-leaks`: exit with code 1 when something grows.
- `--keep-snapshots`: keep the heap snapshots for inspection.

`--help` prints the rest.

## How it works

1. The runner starts Node.js with the inspector and runs the warmup cycles.
2. It collects garbage twice, so finalizers can run in between, and takes a heap snapshot.
3. It runs the measured cycles and takes a second snapshot.
4. The `named-function-count3` comparison reports every function or constructor whose count grew by at least the number
   of cycles.

Up to 20 scenarios of a file are screened together with one pair of snapshots. When a group grows or fails, it is split
until each responsible scenario is measured in its own process. `--group 1` measures everything separately. In a group,
growth in one scenario could be hidden by another one releasing the same kind of object, so use `--group 1` when
investigating a specific API.

A growing scenario is measured a second time with a longer wait, because some timers and caches are cleaned up lazily.

Growth is a hint, not proof. Objects can be kept on purpose, for example modules in the module cache, or be released
later. Confirm a finding with a small script that doesn't use this runner, and with more `--runs`.

Results are written to `.vscode-memory-leak-finder-results/node/named-function-count3`. `npm run build-charts` renders
them as charts.

## Add a scenario

Add `scenarios/<name>.ts` with an exported `run` function and optional `setup`, `teardown` and `skip`, or add an entry to
the `scenarios` record of a `*-matrix.ts` file. One call of `run` is one cycle.

- Await the end of the operation, such as the `close` event. Don't use fixed delays.
- Use distinct file names, because the scenarios of a group share a temporary working directory.
- Use `longLivedSignal` to check that finished operations remove their abort listeners.

`control-retained-function` leaks on purpose, to check the measurement itself. It only runs when selected by name.
