# RPC cancellation tail

Run against an unbundled development workbench. The renderer is the initiating side for calls to extension-host providers.

```sh
node packages/cli/bin/test.js --vscode-path /path/to/vscode/scripts/code.sh --only '^signature-help-late-cancellation.ts' --enable-extensions --run-skipped-tests-anyway --measure rpc-cancellation-tail --check-leaks --runs 3
```

For each local request canceled during capture, the report shows the protocol and request IDs, method, run and milliseconds from cancellation until reply, error, disconnect or the end of observation. Each sample counts canceled calls still pending at a run boundary. Acknowledgment only confirms receipt. Calls made before instrumentation can have missing events. Check the cancellation count before interpreting a zero backlog.

The hook forwards existing logging and stores no payloads. Up to 2,000 completed cancellation records are shown alongside pending cancellations. Counts include omitted records. The result is diagnostic. A prompt reply may still leave provider work running. This measure depends on development RPC logger labels and reports unavailable if the module cannot be loaded.
