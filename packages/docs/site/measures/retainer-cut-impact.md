# retainer-cut-impact

Estimate what would become unreachable if one or two references were removed. The collector works on a copy of the heap graph and never clears fields in the application. This is especially useful when two owners retain the same data and removing either reference alone would leave the data reachable.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --only '^tree-view-refresh-lifecycle-churn.ts' --run-skipped-tests-anyway --enable-extensions --inspect-extensions --measure retainer-cut-impact --check-leaks --measure-after --runs 1 --workers 1
```

Omit `--inspect-extensions` to investigate the renderer separately. Set `RETAINER_CUT_TARGET` to an exact V8 node name such as `TreeItem` to narrow the search. This limits the starting candidates. The byte counts still include all affected new nodes. Run `node packages/memory-leak-finder/test/fixtures/retainer-cut-impact.mjs` to reproduce single, shared and triple ownership with a local Node inspector.

In the tree refresh fixture, `RefreshingTreeProvider.items` owns the current 12,000 rows. Exclude that active set when investigating obsolete rows. For example, look for additional arrays reachable through a cache after a refresh, then compare their owners and sizes with a run that performs cleanup.

## Reading the result

The `retainerCutImpact` report compares two post-GC snapshots of the same V8 isolate. A survivor is a reachable node whose ID was absent at baseline. The report ranks hypothetical cuts by `impact.bytes`, the total shallow size of survivors that would become unreachable. Each affected node contributes once per cut. Different rows can overlap.

- `target` and `targetId` identify the selected object. Each field lists its owner, owner ID and property or context variable.
- `fields[].alone` gives the effect of removing only that field.
- `impact` gives the combined effect. `jointOnly` counts survivors kept alive under either single removal and lost only when both references are removed.
- `targetStillReachable` means at least one path remains. Removing those fields alone would leave the selected object reachable.

For example, if a cache and a listener both hold the same newly allocated subtree of 320 bytes, each field can have zero individual impact while the pair has an impact of 320 bytes. A third independent reference would reduce this pair's impact on that subtree to zero.

## Method and limits

The analysis uses the retainer graph to shortlist up to 64 new objects, closures and native nodes by retained size. For each, it looks back at most 32 steps along a shortest path for a named property or closure variable. After ignoring that edge, it searches for an alternate path to the same target. If found, it tests the alternate field alone and both fields together. It evaluates at most eight distinct initial fields and 24 additional graph traversals. `candidateCount`, `considered`, `traversals` and `truncated` describe this search. The shortlist can miss useful cuts.

Weak edges are excluded. Treat `weakCollectionOnPath` as a warning when a weak collection appears along the inspected path. V8's conditional weak references cannot always be reconstructed from a snapshot. Byte estimates exclude pre-existing objects and can include intentional state such as the active tree rows. Check the owner and compare with a cleaned control before changing code. The measure reports `isLeak: false`.

The two temporary snapshots are parsed sequentially. The baseline contributes only its ID set during the final graph analysis. Capturing snapshots pauses the target, and computing dominators can take substantial time and memory on large heaps.
