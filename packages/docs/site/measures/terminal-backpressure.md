# Terminal backpressure

```sh
node packages/cli/bin/test.js --vscode-path /path/to/vscode/scripts/code.sh --inspect-ptyhost --measure terminal-backpressure --check-leaks --run-skipped-tests-anyway --only '^terminal-write-a-lot-of-data.ts' --runs 1
```

Use a local unbundled VS Code development build with the PTY host running by measurement start. The collector observes output length, pause and resume transitions, acknowledgments, resets and exits. It stores no terminal output. Check that the character count is positive for a flood scenario.

Each row represents one local terminal. Backlog is measured in JavaScript string units. Drain time starts at the latest chunk and ends when the terminal is unpaused and the backlog falls to at most one acknowledgment batch. The last drain remains null while outstanding or after a reset. Pause durations include time still paused at capture end. The totals sum pause times across terminals and report the highest single-terminal peak. Run samples are cumulative.

Compare equal output volumes. A pause can be the intended flow-control response. The PTY counters do not measure painting or shell command duration. The flood scenario separately logs `TERMINAL_FOLLOW_UP_MS` from submitting a second command until its completion file is observed. That end-to-end delay includes the automation and file polling overhead.
