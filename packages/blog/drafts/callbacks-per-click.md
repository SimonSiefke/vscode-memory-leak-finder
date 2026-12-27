---
title: "One click, five callbacks"
description: "A listener leak can show up in the work a click does long before you notice the memory use."
date: "2026-12-27"
tags: ["VS Code", "Events"]
---

The first time you open a view, selecting an item updates the details pane. By the fifth time, selecting an item updates the pane five times. You still see one result. All five callbacks wrote the same thing.

Here’s the entire problem in a Node.js script.

```js
import { EventEmitter } from 'node:events'

const selection = new EventEmitter()
let calls = 0

function open() {
  const update = () => calls++
  selection.on('change', update)
  return () => selection.off('change', update)
}

for (let visit = 1; visit <= 5; visit++) {
  const close = open()
  calls = 0
  selection.emit('change')
  console.log(calls)
  // close()
}
```

![Five visits produce one event each. With missing cleanup the callbacks climb from one to five. Calling close keeps them at one.](./images/callbacks-per-click.svg)

Uncomment `close()` and run it again. The same five selections now cause five updates in total. Previously they caused fifteen.

## Count both sides of the event

Five updates could also mean that one click emitted five events. Counting only the updates would send you looking in the wrong place.

In a VS Code development build, the [emitter probe](https://github.com/SimonSiefke/vscode-memory-leak-finder/blob/a241264b6dc5d5f1da7820ee529d854dafc7fa83/packages/docs/site/measures/emitter-deliveries-per-action.md) can count both. The Outline scenario selects the same symbol each time and measures through the cursor assertion.

```sh
node packages/cli/bin/test.js \
  --vscode-path /path/to/vscode/scripts/code.sh \
  --only '^outline-view-symbol-provider-churn.ts' \
  --run-skipped-tests-anyway --enable-extensions \
  --measure emitter-deliveries-per-action --runs 5
```

Look at one emitter ID across visits. If fires stay flat while deliveries grow, run again with `VMLF_EMITTER_REGISTRATION_STACKS=1` to look for repeated registrations. If both go up together, investigate who’s firing the event. A previously bound `fire` can escape instrumentation, so check that the probe actually saw the fires.

My favorite regression test here is to close the view and select one more item. The correct number of updates to that view is zero.
