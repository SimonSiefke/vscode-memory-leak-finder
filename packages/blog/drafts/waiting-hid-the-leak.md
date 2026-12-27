---
title: "Waiting for the queue hid the leak"
description: "An edit telemetry test in VS Code had to leave the editor open and the iterator alone."
date: "2026-12-27"
tags: ["VS Code", "Async iterators"]
---

Type a character, undo it, redo it. The editor needs the latest version of the text. Undo needs enough information to get back to earlier versions. Does the code collecting edit statistics still need every document snapshot it has already processed?

That’s a much smaller question than “Did memory usage go up while typing?” It also turned out to be surprisingly easy to answer incorrectly.

## The helpful wait

A natural place to check for old snapshots is after the edit queue has finished. The trouble with calling `waitForQueue()` in this particular pipeline was that it restarted the iterator. Restarting it released a replay buffer holding the very objects the test was looking for.

![Calling waitForQueue restarts the iterator and clears the replay buffer. Observing progress preserves the original iterator until collection is checked.](./images/waiting-hid-the-leak.svg)

A user can leave a document open for hours without performing that extra cleanup. The test needed to do the same, just a little faster.

## Watch the output

The [edit telemetry scenario](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/docs/site/scenarios/edit-telemetry-document-snapshots.md) uses a 3,000-line file in an unbundled VS Code development build. It observes the existing pipeline as it publishes updates. Each typing, undo and redo phase has to produce an edit, and publication has to catch up with the latest input.

The probe keeps weak references to the `StringText` wrappers. Two details make the result useful.

- The newest two snapshots are excluded. A suspended consumer can still have its last loop value.
- The check runs while the document is open. Closing it could clean up the entire pipeline.

Undo history can still hold strings. The test asks specifically whether the obsolete wrappers survive garbage collection.

## Put the bug back

In the [recorded Linux trial](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/docs/site/scenarios/edit-telemetry-document-snapshots.md#validation), restoring the replaying iterator kept all 17 measured old snapshots alive during warmup. The fixed version passed, including a later run with five measured iterations.

That warmup failure is the result I’d want to preserve. If someone simplifies the test by waiting for the queue again, the old implementation should still fail. Otherwise the test has quietly acquired its own fix.
