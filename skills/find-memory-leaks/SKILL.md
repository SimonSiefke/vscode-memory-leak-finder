---
name: find-memory-leaks
description: Find, fix and verify memory leaks in JavaScript projects with vscode-memory-leak-finder. Use when the user asks to look for memory leaks in a GitHub repository, an npm package, Node.js itself, a browser library or VS Code, to write memory leak scenarios, to confirm a suspected leak, or to fix a leak and prepare a pull request with before and after measurements.
---

# Find memory leaks

Write many small scenarios, let heap snapshots decide which ones leak, fix the cause, and measure again.
Reading code gives you ideas for scenarios. Only a measurement makes something a leak.

## 1. Set up

Use the user's checkout of vscode-memory-leak-finder if there is one. Otherwise clone it:

```sh
git clone https://github.com/SimonSiefke/vscode-memory-leak-finder.git
cd vscode-memory-leak-finder
npm run install:ci
```

Put scenarios on a branch in their own git worktree, so that the user's checkout stays as it is. Clone each repository
to be fixed next to it, not into it.

Choose the runner by where the code runs:

| Target                                  | Runner                                        | Read before writing scenarios                      |
| --------------------------------------- | --------------------------------------------- | -------------------------------------------------- |
| npm package or Node.js core, in Node.js | `npm run e2e:node`, `packages/node-e2e`       | [references/scenarios.md](references/scenarios.md) |
| Bun                                     | `npm run e2e:bun`, `packages/node-e2e`        | [references/scenarios.md](references/scenarios.md) |
| npm package in a web page               | the same, with a scenario for headless Chrome | [references/scenarios.md](references/scenarios.md) |
| VS Code                                 | `node packages/cli/bin/test.js`               | [references/vscode.md](references/vscode.md)       |

Check the runner first. It must report this scenario as growing, because it leaks on purpose:

```sh
npm run e2e:node -- --only control-retained-function
```

If `e2e:node` doesn't exist, the checkout is too old for the first two rows. Update it, or tell the user.

## 2. Look for candidates

Read the package's public API, then its source. Look for something that lives long and collects things that should not:

- Listeners on an object that outlives the operation: a shared `AbortSignal`, a reused stream or socket, `window`,
  `process`, a parent call.
- Cleanup that only runs on success. Follow errors, timeouts, cancellation, early responses and "closed before it
  was ready".
- Module-level `Map`, `Set` and array caches, and what removes their entries.
- Timers, intervals, observers and pending promises that are never cancelled.
- `FinalizationRegistry` without an unregister token, and `WeakMap` values that point back to their key.
- A `dispose`, `close` or `destroy` method that misses one of the fields the constructor fills.

Closed issues and fixes about leaks in the repository show which areas are fragile. Search open issues and pull
requests too, so that you don't fix something that is already being fixed.

## 3. Write scenarios broadly

One cycle uses the API as its documentation says and cleans up completely. Cover the normal path of every important
API, then combine: each way to end an operation, with and without a timeout, a signal, an error, a reused connection.
Dozens of scenarios for one package are normal, because related ones are measured together.

## 4. Measure

```sh
npm run e2e:node -- --only '^npm-ws/' --check-leaks
```

Compare each delta with the number of runs, 17 by default:

- **A multiple of the runs** (17, 34, 765): something stays per cycle. Continue.
- **Less than that, or growth that stops with more `--runs`**: a cache or lazy setup. Not a leak.
- **`FAIL`**: usually a mistake in the scenario. Fix it, don't drop it.

Many rows often have one cause. The class with exactly one instance per cycle is the best place to start.

## 5. Confirm before fixing

A finding counts only when all of these hold:

1. It grows again on its own with `--group 1`, and grows in proportion with more `--runs`.
2. A short script without this runner shows it too: run the cycle many times, collect garbage with `node --expose-gc`,
   and count the objects, for example with `WeakRef` or `v8.queryObjects`.
3. The scenario is correct. It awaits the end of the operation and calls every documented cleanup method.
4. The package is at fault, not a dependency or Node.js. If it is a dependency, fix it there.
5. Keeping the object has no purpose, such as a listener that still has to reject a pending promise.

Write down what holds the object: _what keeps what, and which event should have released it_. If you can't say that yet,
use `--keep-snapshots` and follow the retainers.

## 6. Fix

- One branch per leak, from the current default branch of the repository.
- Make the smallest change that releases the object where the lifecycle ends. Don't hide it with a `WeakRef`, a size
  limit or a timeout.
- Keep the behaviour. Check what happens on abort, on error, and when the object is used again after cleanup.
- Follow the repository's style. Add a regression test if similar code has tests, and check that it fails without
  the fix.
- Run the repository's own tests, lint and type check.

## 7. Verify

Build the fixed package, and run the same scenario with the same number of runs against it:

```sh
npm pack --pack-destination /tmp            # in the package that was fixed
npm run e2e:node -- --only '^npm-ws/' --package ws=file:/tmp/ws-8.23.4.tgz --check-leaks
```

The packages are cached by version and path, so give a rebuilt tarball a new file name. The scenario must now be `OK`,
and the other scenarios of the package must not have become worse. If a row remains, say so.

Commit the scenarios to the vscode-memory-leak-finder branch, including the clean ones. They find the leak if it
comes back.

## 8. Report, and ask before publishing

Tell the user for each repository: the confirmed leaks with before and after counts, growth you did not confirm, and
which areas you did not cover. "No leaks found in these 40 scenarios" is a good result.

Don't push, open a pull request or comment unless the user asked for it. When they did, read
[references/pull-request.md](references/pull-request.md) first. By default, "draft PR" means a draft in the user's own
fork. Opening one in the original repository needs a clear request for that repository.
