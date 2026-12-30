# Model reference balance

Track references acquired through the text model resolver in an unbundled VS Code development renderer.

```sh
node packages/cli/bin/test.js --vscode-path /path/to/vscode/scripts/code.sh --only '^diff-editor-lifecycle-churn.ts' --run-skipped-tests-anyway --measure model-reference-balance --measure-after --check-leaks --runs 3
```

The report shows the number acquired, released, outstanding and the peak outstanding count. Each run samples the current balance. For each outstanding acquisition, inspect its ID, resource basename, caller, first run and age in milliseconds. Prefer the mapped location when available. Resources with the same basename can share a label.

Only acquisitions made during capture count. A single model can have many independent references. Releasing a reference is separate from asynchronous destruction of its model. A positive balance may reflect intentional ownership. The measure is informational. Inspect the acquisition count to verify the scenario reached the resolver. Packaged builds without the development module report unavailable.
