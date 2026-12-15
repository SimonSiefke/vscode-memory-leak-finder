# Emitter deliveries per action

```sh
node packages/cli/bin/test.js --vscode-path /path/to/vscode/scripts/code.sh --measure emitter-deliveries-per-action --check-leaks --runs 3 --run-skipped-tests-anyway --enable-extensions --only '^outline-view-symbol-provider-churn.ts'
```

In an unbundled development renderer, count synchronous VS Code Emitter fires and actual listener invocations. The Outline scenario brackets selection of the same symbol up to the cursor assertion. Other scenarios use the whole run by default. To focus on one action, call `globalThis.__memoryLeakFinderEmitterDeliveriesPerAction?.beginAction?.()` and `endAction?.()` in the workbench around that operation once per run.

Samples include all emitters. Each run also lists up to 100 emitters ranked by deliveries, with IDs stable within the capture. Rising callbacks per event on one emitter can indicate duplicate subscriptions. Compare like actions and allow for background activity. The result is informational.

A caller can bind `fire` before the probe starts. Delivery counts still include those callbacks, but event counts can be low. A row without an observed event reports `null` for callbacks per event. The overall sample also omits its ratio when it detects deliveries without any observed fire on an emitter.

For a focused second pass, set `VMLF_EMITTER_REGISTRATION_STACKS=1`. The tracker captures a generated registration location for listeners added via the event getter during measurement. Existing listeners and subscriptions through previously cached event functions use callback names where available. Stack collection adds overhead. The tracker restores the original methods and getter on release.
