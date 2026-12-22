# Scenarios for VS Code

Scenarios are files in `packages/e2e/src`. Copy one that is close to what you need: `setup` prepares the workspace, and
`run` performs one cycle through the page objects and ends in the state where it started.

```sh
node packages/cli/bin/test.js --only editor-open --measure named-function-count3 --measure-after --runs 17
```

- The first run downloads VS Code. It opens a window, so on Linux without a display use `xvfb-run -a`.
- `--help` lists the options, and `packages/docs/site/measures/index.md` lists the measures.
- By default the renderer process is measured. Use `--measure-node`, `--inspect-extensions`, `--inspect-ptyhost` or
  `--inspect-shared-process` for the others.
- `--vscode-path <checkout>/scripts/code.sh` measures a local build. Use it to compare the code before and after a fix.
- Run one VS Code at a time. Parallel windows disturb each other's focus and timing.
- Results are in `.vscode-memory-leak-finder-results`.

Typical causes in VS Code are a disposable that is created but not registered, a `DisposableStore` that is filled on
every render but never cleared, and a listener on a service that outlives the widget. Prefer the existing helpers, such
as `this._register`, `MutableDisposable` and `DisposableStore`.
