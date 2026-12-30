# Retired resource owners

This diagnostic looks for models, document records, diagnostic entries, watchers and caches that still reference a resource after a scenario has closed and deleted it. It reports one target per invocation. Start with the JSON language server on Linux.

```sh
node packages/cli/bin/test.js --cwd packages/e2e --only '^json-document-schema-churn.ts' --run-skipped-tests-anyway --enable-extensions --inspect-process jsonServerMain --measure retired-resource-owners --check-leaks --measure-after --runs 5 --workers 1
```

Omit `--inspect-process jsonServerMain` to inspect the renderer or replace it with `--inspect-extensions` to inspect the extension host. The server runs in a separate process.

## Scenario contract

Generate a unique basename for each resource. Return identifiers only after close and deletion succeed. The worker passes them to the coordinator outside the measured process. Warmup runs are excluded.

```ts
return { retiredResources: [documentName, schemaName] }
```

The [JSON schema churn scenario](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/main/packages/e2e/src/json-document-schema-churn.ts) demonstrates the contract. Missing IDs produce `available: false`. Use synthetic IDs without personal data, and avoid reusing basenames across directories.

## Reading the result

- `retiredResources` pairs each generated ID with its one-based measured run. `processType` identifies the inspected target.
- `owners` lists matching live objects, ordered by retirement run. Each row has an owner ID, a matching field, and up to 24 edges from the end of one shortest non-weak path. One owner referencing two retired resources appears twice.
- `caches` lists schema and cache references separately. A cache that keeps only the last few documents can be intentional. Repeat with more runs and check whether the oldest resources remain.
- The report shows the first 100 rows per group. `ownerCount` and `cacheCount` include all matches.

The collector analyzes one final heap snapshot, checking flat strings and dictionary keys against complete basenames, absolute paths and file URIs. It uses field names and constructor names as evidence. Plain log strings, history paths and isolated URI objects are excluded. Minification, alternative URI encodings, different container layouts and identical basenames can hide or misattribute a reference. Missing rows give no guarantee of cleanup. The report is informational (`isLeak: false`).
