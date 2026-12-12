# Rust development

Twenty-nine opt-in scenarios exercise the real rust-analyzer extension against a small Cargo project. The debug scenarios also install CodeLLDB. Together they cover the language features, server lifecycle, terminal, task, test and debug integrations that a Rust developer uses every day, so repeated iterations can reveal leaks in VS Code and in rust-analyzer's extension host code.

| Scenario                             | Measured iteration                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `editor-rust-completion`             | Type a member access, accept rust-analyzer's method completion, verify the inserted call, then revert the file.  |
| `editor-rust-completion-auto-import` | Type part of an unimported function, accept its flyimport completion, verify the added `use` item, then revert.  |
| `editor-rust-hover`                  | Show the hover for a method call and verify its signature.                                                       |
| `editor-rust-signature-help`         | Trigger parameter hints inside a call and verify the signature, then close them.                                 |
| `editor-rust-go-to-definition`       | Go to a method's definition in another module and verify the target file and line.                               |
| `editor-rust-peek-definition`        | Peek a method's definition in another module, then close the peek widget.                                        |
| `editor-rust-find-all-references`    | Find all references of a method across three files in the References view, then clear the results.               |
| `editor-rust-rename`                 | Rename a method across files, verify the edits, rename it back, and save.                                        |
| `editor-rust-inlay-hints`            | Verify type and parameter inlay hints, turn inlay hints off and on, and verify they disappear and come back.     |
| `editor-rust-diagnostics`            | Introduce a type error, save to run cargo check, verify the squiggle and the Problems count, then undo and save. |
| `editor-rust-quick-fix`              | Call an unimported function, apply the import quick fix, verify the `use` item, then revert.                     |
| `editor-rust-format`                 | Format a badly formatted module with rustfmt, verify the result, then undo.                                      |
| `editor-rust-semantic-tokens`        | Inspect a struct name and verify its semantic token.                                                             |
| `editor-rust-outline`                | Show the outline of a module, verify its functions, and select one.                                              |
| `editor-rust-call-hierarchy`         | Open the call hierarchy of a private function and move through its callers.                                      |
| `editor-rust-workspace-symbol`       | Search a function with Go to Symbol in Workspace and open it.                                                    |
| `editor-rust-expand-macro`           | Run **rust-analyzer: Expand macro recursively at caret** on `println!` and verify the expansion editor.          |
| `editor-rust-analyzer-restart`       | Run **rust-analyzer: Restart server**, wait until it is ready, and verify inlay hints and hovers again.          |
| `editor-rust-analyzer-stop-start`    | Stop the server, verify its inlay hints disappear, start it again, and verify inlay hints and hovers.            |
| `editor-rust-code-lens-run`          | Click the **Run** code lens on `main` and verify the program output in the task terminal.                        |
| `editor-rust-code-lens-run-tests`    | Click the **Run Tests** code lens on the test module and verify the cargo test result.                           |
| `terminal-rust-cargo-run`            | Run `cargo run` in the integrated terminal and verify the program output.                                        |
| `terminal-rust-cargo-test`           | Run `cargo test` in the integrated terminal and verify the test result.                                          |
| `task-rust-cargo-build`              | Run a `cargo` task provided by rust-analyzer and verify that the build finished.                                 |
| `testing-rust-run-all-tests`         | Run all tests from rust-analyzer's Test Explorer integration and verify the summary, then clear the results.     |
| `debug-rust`                         | Start the CodeLLDB launch configuration, pause at a breakpoint in `main`, then stop.                             |
| `debug-rust-step`                    | Pause at a breakpoint, step over one statement, then stop.                                                       |
| `debug-rust-evaluate`                | Pause at a breakpoint, step, evaluate a local variable in the Debug Console, then stop.                          |
| `debug-rust-code-lens`               | Click the **Debug** code lens on `main`, pause at a breakpoint, then stop.                                       |

Use an official VS Code build, marketplace access, and a stable Rust toolchain with the `rust-src` and `rustfmt` components. The scenarios look for `cargo` on `PATH` and in `$CARGO_HOME/bin` (`~/.cargo/bin` by default); set `RUST_E2E_CARGO` to an executable path to choose a particular one. rust-analyzer uses the server bundled with the marketplace extension.

Setup copies the fixture project from `packages/e2e/fixtures/rust-development` into the harness workspace, writes workspace settings and a cargo task, builds all targets once so later cargo invocations are fast and offline, installs rust-analyzer (and CodeLLDB for the debug scenarios), and waits until rust-analyzer's status bar item reports that indexing finished. The project has no dependencies, so cargo needs no network access.

Assertions check real editor text, inlay hints, widgets, terminal output and Test Explorer results. Terminal commands contain no expected output, so echoed command text cannot satisfy the output checks. Scenarios that edit source files revert, undo or save them back to their original contents, so every iteration starts from the same project.

Run all scenarios with:

```sh
for scenario in $(ls packages/e2e/src | grep -E '^(editor|terminal|task|testing|debug)-rust' | sed 's/\.ts$//'); do
  node packages/cli/bin/test.js --cwd packages/e2e --only "^$scenario.ts" --runs 3 --enable-extensions --run-skipped-tests-anyway --run-network-tests-anyway || break
done
```

For renderer measurements, replace `--runs 3` with `--runs 17` and add `--check-leaks --measure-after --measure named-function-count3`. Add `--inspect-extensions` for a separate extension-host run, which covers rust-analyzer's and CodeLLDB's extension code. The rust-analyzer language server and the LLDB adapter run in their own processes and are not part of the extension-host heap.

The scenarios are skipped by default and marked `requiresNetwork` because they install marketplace extensions during setup. They need `--enable-extensions`: with extensions disabled, the installed extensions cannot be enabled.
