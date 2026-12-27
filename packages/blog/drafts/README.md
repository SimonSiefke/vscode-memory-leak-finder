# Blog drafts

These 20 drafts are outside the published site. Each Markdown file has a matching SVG in [images](./images/). To publish a selection later, copy the post and its image into `site/posts/` and `site/posts/images/` respectively and set the publication date.

The Node.js measurements used version 26.14.0 on Linux. The edit telemetry article cites the earlier trial in the repository. Charts marked as examples illustrate the code or a hypothetical sequence.

## JavaScript and browser leaks

1. [How 10 bytes can keep 100 MiB alive](./ten-bytes.md) — A file index only needs the first ten bytes of each file. Why does it still have the entire file?
2. [What happens to the loser of Promise.race?](./racing-a-promise.md) — Race 3,000 operations against the same shutdown promise, then count the promises that survive.
3. [The listener added after dispose()](./late-subscription.md) — Close a preview while it loads and the cleanup can run before there’s anything to clean up.
4. [The function that kept a megabyte without reading it](./shared-closure.md) — Two tiny functions share a scope. Keep one, discard the other and count what V8 keeps.
5. [The request that failed to leave the queue](./errors-in-flight.md) — A single rejected promise explains why an activity indicator keeps spinning and a set keeps growing.
6. [I removed the element. Why is it still in the heap?](./detached-preview.md) — Two calls to bind look identical in a code review. The browser sees two different listeners.
7. [Why unref() didn’t stop my timer](./unref.md) — A command can exit cleanly while the same code keeps an old session alive in a server.
8. [The leak that needed a second filename](./cache-keys.md) — A cache can pass a thousand open and close cycles when the test reuses one path.
9. [The preview URL that outlived its image](./blob-urls.md) — Removing an image leaves one more place to look for the file behind it.
10. [I deleted the cache entry. Nothing was freed.](./two-owners.md) — A heap snapshot experiment where removing either reference saves zero bytes and removing both saves 32,912.

## Experiments and debugging

11. [Did the garbage collector get my object?](./weak-reference-test.md) — Test a closed panel and an open panel side by side without keeping either alive by accident.
12. [Reading a V8 heap snapshot in 20 lines](./reading-a-heap-snapshot.md) — Find 17 bookmarks in a JSON file that barely mentions the word Bookmark.
13. [Three heaps, eight survivors each](./eight-survivors.md) — A growing list, a one-time cache and a rolling history end with the same count. Their ages tell them apart.
14. [One click, five callbacks](./callbacks-per-click.md) — A listener leak can show up in the work a click does long before you notice the memory use.
15. [How to test an npm package for leaks](./testing-an-npm-package.md) — Give a WebSocket two different endings and check what survives each one in a fresh process.

## Inside VS Code

16. [Waiting for the queue hid the leak](./waiting-hid-the-leak.md) — An edit telemetry test in VS Code had to leave the editor open and the iterator alone.
17. [One open file, three missing releases](./one-model-many-references.md) — Why counting text models can miss a leak in an editor that opens the same file repeatedly.
18. [You might be looking at the wrong VS Code heap](./wrong-heap.md) — Follow one HTML completion from the editor to the process that computes it.
19. [The terminal printed one line. Where did eight megabytes go?](./terminal-backlog.md) — A progress display can rewrite the same row thousands of times while output queues up behind it.
20. [The browser tab that arrived after it closed](./closing-a-tab.md) — Check the identities of Electron WebContents when creating and closing a view overlap.
