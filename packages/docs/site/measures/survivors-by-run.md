# survivors-by-run

Find source locations that retain new objects across several runs of an action. This diagnostic can surface a slower leak that falls below the `named-function-count3` threshold.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --only '^quick-pick-extension-api-late-items.ts' --run-skipped-tests-anyway --enable-extensions --measure survivors-by-run --check-leaks --measure-after --runs 17 --workers 1
```

The example targets the renderer. Repeat with `--inspect-extensions` to investigate the extension host separately. The measure supports browser, Node and worker targets that provide V8 heap snapshots and `Runtime.getIsolateId`.

## Reading the results

After warm-up, the collector takes a post-GC baseline, then snapshots at run 1, every fourth run after that and the final run. It records each live object's first observed checkpoint by V8 ID. For 17 runs, `checkpoints` is `[0, 1, 5, 9, 13, 17]`. Each number in a row's `survivorCounts` describes a **different group of objects still alive at run 17**. Baseline objects are excluded.

| Example                   | Run 1 | Runs 2–5 | Runs 6–9 | Runs 10–13 | Runs 14–17 |
| ------------------------- | ----: | -------: | -------: | ---------: | ---------: |
| Retain one every two runs |     0 |        2 |        2 |          2 |          2 |
| Populate a cache once     |     8 |        0 |        0 |          0 |          0 |
| Keep the latest eight     |     0 |        0 |        0 |          4 |          4 |

Reproduce these controls locally with `node packages/memory-leak-finder/test/fixtures/survivors-by-run.mjs`.

The `survivorsByRun` result includes the total `survivors` and `locationCount`. The top 100 `rows` rank by the number of contributing intervals, then earliest survivor and total count. Each row gives the generated `sourceLocation`, `originalLocation` and name when a source map resolves, and a representative ID from the earliest contributing interval. Its `path` follows a shortest path from the root, excluding weak edges. Long paths show the last 32 steps with `pathTruncated` set. A representative path may differ from other paths to the same object.

## Limits

Only objects with V8 source locations are tracked. Counts indicate surviving identities, so replacing a cache entry can contribute even if its owner stays the same size. A cache filling slowly can resemble a leak. Repeat with more runs and inspect the owner before changing code. The measure reports `isLeak: false`.

Snapshots and forced GC perturb timing. The collector reuses one temporary heap file and keeps first-seen IDs for the live set in a dedicated heap worker. An isolate change starts a fresh baseline at the observed run, visible as a nonzero first checkpoint. At least one complete run in the final isolate is required.
