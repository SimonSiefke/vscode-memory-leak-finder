# Growing collections by owner

A watcher registry can gain an entry every run while a different map shrinks by the same amount. This diagnostic tracks each Map and Set independently and links growth to a field or other retaining edge.

For example, the file watcher fixture creates a unique pattern and disposes its watcher on each run. To inspect the extension host, run the following command from the repository root.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --only '^file-system-watcher-unique-patterns.ts' --run-skipped-tests-anyway --enable-extensions --inspect-extensions --measure growing-collections-by-owner --check-leaks --measure-after --runs 5 --workers 1
```

The measure supports the renderer, Node processes and workers. Use a single live target throughout the run. The inspector queries objects inheriting from the selected realm's Map and Set prototypes. It uses native size getters so entries with primitive keys count too. Weak collections are outside its scope.

## Reading the result

- `growing` ranks baseline collections by positive net change. A map with `sizes` of `[4, 5, 6, 7]` gained three entries over three runs. A flat ending can indicate a cache reaching capacity.
- `created` ranks nonempty collections first seen after baseline by final size. A replacement under the same field gets its own ID and history. Each list shows up to 100 rows, with full counts in `growingCount` and `createdCount`.
- `firstRun` is zero for the baseline. Each `sizes` series starts at that collection's first observation. `delta` is the change since then. `oldestSampledKeyRun` is the earliest observation of a current object key among the first 16 entries sampled at each checkpoint. Set members act as keys. The field is null if no sampled key can be tracked weakly. Reinsertions can reuse an earlier observation.
- `ownerPath` is one shortest path from a root through non-weak snapshot edges. The last segment often identifies a service and field. `retainedBytes` is the collection's estimated retained size at the final snapshot. Nested collections can overlap. A missing heap ID or path is reported as null, for example if a collection disappears before attribution.

Tracking uses weak references to collections and object keys. Inspector query handles are released between samples. If a candidate exists, one temporary heap snapshot is captured after the last sample and removed after analysis. Object enumeration and snapshot capture can pause the target. Use this separately from timing measurements.

The result is informational (`isLeak: false`). Inspect the owning field and repeat the scenario with cleanup or a fixed pattern to check whether growth persists.
