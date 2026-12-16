# Leak categories

This page lists common memory leak patterns. Each category has a stable code (`ML-1`, `ML-2`, ...), a title, a short description and a minimal example of the problem. Use the codes in issues, pull requests and investigation notes to say what kind of leak was found.

A real leak often fits more than one category. For example, a listener that is registered after its owner was disposed because an `await` finished late is both a [race condition](#ml-5) and an [event listener leak](#ml-1). List every code that applies and put the root cause first, for example `ML-5, ML-1`.

The examples are simplified TypeScript in the style of VS Code. The _Fix_ line names the usual remedy, and _Signals_ lists measures that often show the pattern. Read the [measure catalog](/measures/) before interpreting a result: a rising count is a lead, not proof.

| Code            | Title                     | What stays alive                                                  |
| --------------- | ------------------------- | ----------------------------------------------------------------- |
| [ML-1](#ml-1)   | Event listener leak       | A listener on a longer-lived event source and everything it uses  |
| [ML-2](#ml-2)   | Abort controller leak     | `abort` listeners and controllers attached to a long-lived signal |
| [ML-3](#ml-3)   | Timer leak                | An interval or timeout callback and its closure                   |
| [ML-4](#ml-4)   | Missing disposal          | A disposable that no owner ever disposes                          |
| [ML-5](#ml-5)   | Race condition            | State registered after the owner was disposed or replaced         |
| [ML-6](#ml-6)   | Leak on error             | Resources whose cleanup is skipped when an error is thrown        |
| [ML-7](#ml-7)   | Unbounded collection      | Map, set or array entries that are added but never removed        |
| [ML-8](#ml-8)   | Detached DOM nodes        | Elements removed from the document but still referenced           |
| [ML-9](#ml-9)   | Observer leak             | A `ResizeObserver`, `MutationObserver` or `IntersectionObserver`  |
| [ML-10](#ml-10) | Pending promise leak      | A promise that never settles and its continuations                |
| [ML-11](#ml-11) | Reference count imbalance | A ref-counted object acquired more often than it is released      |
| [ML-12](#ml-12) | Closure capture           | Large variables kept by an unrelated closure in the same scope    |
| [ML-13](#ml-13) | Process and handle leak   | Child processes, file watchers, sockets and file descriptors      |

## ML-1: Event listener leak {#ml-1}

A listener is added to an event source that lives longer than the listener's owner and is never removed. The source keeps the callback, and the callback keeps everything it references, usually the whole owner.

```ts
class Preview {
  constructor(private readonly editor: ICodeEditor) {
    window.addEventListener('resize', () => this.layout())
    this.editor.onDidChangeModel(() => this.render())
  }

  dispose(): void {
    // Neither listener is removed. The window and the editor keep this Preview alive.
  }
}
```

_Fix:_ keep the returned disposable and dispose it with the owner, for example `this._register(editor.onDidChangeModel(...))` or `this._register(addDisposableListener(window, 'resize', ...))`.

_Signals:_ `event-listener-count`, `event-listeners-with-stack-traces`, `dom-listeners`, `named-emitter-count`, [emitter deliveries per action](/measures/emitter-deliveries-per-action).

## ML-2: Abort controller leak {#ml-2}

An `AbortSignal` that lives for a long time, or never aborts, collects one `abort` listener per operation. Each listener keeps its operation's controller and closure alive after the operation has finished.

```ts
const shutdown = new AbortController() // lives as long as the application

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  shutdown.signal.addEventListener('abort', () => controller.abort())
  const response = await fetch(url, { signal: controller.signal })
  return response.json()
  // The 'abort' listener is never removed: every call adds one to shutdown.signal.
}
```

_Fix:_ remove the listener in a `finally` block, or add it with `{ signal: controller.signal }` and call `controller.abort()` when the operation is done.

_Signals:_ `abort-controller-count`, `abort-signal-count`, `event-listener-count`.

## ML-3: Timer leak {#ml-3}

An interval is never cleared, or a timeout is rescheduled forever. The timer keeps its callback, and the callback keeps its owner, even after the owner was disposed.

```ts
class StatusPoller {
  private readonly items = new Map<string, Status>()

  constructor() {
    setInterval(() => this.refresh(), 1000)
  }

  dispose(): void {
    this.items.clear()
    // The interval keeps running and keeps this StatusPoller alive.
  }
}
```

_Fix:_ store the handle and call `clearInterval` or `clearTimeout` on disposal, or use a disposable helper such as `IntervalTimer` or `RunOnceScheduler`.

_Signals:_ `active-interval-count`, `active-timeout-count`, `dom-timer-count`, `tracked-timeouts`, [idle CPU after scenario](/measures/idle-cpu-after-scenario).

## ML-4: Missing disposal {#ml-4}

An object that must be disposed is created, but no owner disposes it. Common cases are emitters, scoped services, disposable stores and editor contributions that are created without `_register(...)`, or a `dispose()` method that forgets a field.

```ts
class SearchWidget extends Disposable {
  private readonly _onDidSubmit = new Emitter<string>() // not registered
  private readonly inputBox: InputBox

  constructor(element: HTMLElement, contextKeyService: IContextKeyService) {
    super()
    const scopedContextKeyService = contextKeyService.createScoped(element) // never disposed
    this.inputBox = new InputBox(element, scopedContextKeyService) // never disposed
  }
}
```

_Fix:_ register each disposable with its owner when it is created, for example `this._register(new Emitter<string>())`.

_Signals:_ `disposable-count`, `disposable-difference`, `disposables`, `growing-disposable-stores`, `disposable-store-sizes`, [retired resource owners](/measures/retired-resource-owners).

## ML-5: Race condition {#ml-5}

Asynchronous work finishes after its owner was disposed or after a newer request replaced it, and then registers listeners or stores results. Cleanup already ran, so nothing removes them. These leaks often depend on timing and can appear only in some runs.

```ts
class OutlineModel {
  private listener: IDisposable | undefined

  async update(model: ITextModel): Promise<void> {
    const symbols = await this.provider.getSymbols(model) // dispose() can run while waiting
    this.listener?.dispose()
    this.listener = model.onDidChangeContent(() => this.render(symbols))
  }

  dispose(): void {
    this.listener?.dispose()
  }
}
```

_Fix:_ after each `await`, check a disposed flag or a `CancellationToken` that is cancelled on disposal, and dispose results that arrive too late.

_Signals:_ compare repeated runs with `event-listener-count`, `disposable-difference`, `pending-promise-count` or [survivors by run](/measures/survivors-by-run); timing-dependent growth can vary between runs.

## ML-6: Leak on error {#ml-6}

Cleanup runs only on the success path. When a step throws or a promise rejects, the function exits early and skips the code that would release its resources. A `catch` block that swallows the error hides the leak.

```ts
async function runCommand(terminal: ITerminalInstance, command: string, output: string[]): Promise<void> {
  const listener = terminal.onData((data) => output.push(data))
  await terminal.sendText(command, true) // if this throws, the listener is never disposed
  listener.dispose()
}
```

_Fix:_ release resources in `finally`, or register them with a `DisposableStore` that is disposed in `finally`.

_Signals:_ run a scenario that exercises the failure path, then compare `event-listener-count` or `disposable-difference` with a successful run.

## ML-7: Unbounded collection {#ml-7}

A cache, registry or history adds an entry for every document, request or session and never removes it. The collection itself is reachable, so all entries stay alive.

```ts
const decorationsByUri = new Map<string, IDecoration[]>()

workspace.onDidOpenTextDocument((document) => {
  decorationsByUri.set(document.uri.toString(), computeDecorations(document))
})
// Nothing deletes the entry when the document closes.
```

_Fix:_ delete entries when their key's lifetime ends, cap the size (for example with an `LRUCache`), or use a `WeakMap` keyed by the owning object.

_Signals:_ [growing collections by owner](/measures/growing-collections-by-owner), `growing-arrays`, `map-size`, `set-size`, `largest-array-count`.

## ML-8: Detached DOM nodes {#ml-8}

An element is removed from the document, but JavaScript still references it. A detached node keeps its whole subtree, its listeners and the objects they reference.

```ts
class HoverList {
  private readonly rows: HTMLElement[] = []

  render(items: string[]): void {
    this.container.replaceChildren() // the old rows leave the document...
    for (const item of items) {
      const row = document.createElement('div')
      row.textContent = item
      this.rows.push(row) // ...but stay in this array
      this.container.append(row)
    }
  }
}
```

_Fix:_ clear references to removed elements, for example `this.rows.length = 0` before rendering again.

_Signals:_ `detached-dom-node-count`, `detached-dom-node-roots`, `detached-dom-nodes-with-stack-traces`, `dom-node-count`.

## ML-9: Observer leak {#ml-9}

A `ResizeObserver`, `MutationObserver` or `IntersectionObserver` observes a long-lived element, such as the workbench container, and is never disconnected. The element keeps the observer, and the observer's callback keeps its owner.

```ts
class MinimapView {
  constructor(workbenchContainer: HTMLElement) {
    const observer = new ResizeObserver(() => this.layout())
    observer.observe(workbenchContainer)
    // No observer.disconnect() when the view is disposed.
  }
}
```

_Fix:_ call `disconnect()` on disposal, for example with `this._register(toDisposable(() => observer.disconnect()))`.

_Signals:_ `resize-observer-count`, `resize-observers-with-stack-traces`, `mutation-observer-count`, `intersection-observer-count`.

## ML-10: Pending promise leak {#ml-10}

A promise never settles because a response, event or callback never arrives. Its resolver and every `await` waiting for it stay alive, together with the state they captured.

```ts
class WorkerClient {
  private readonly pending = new Map<number, (result: unknown) => void>()

  request(id: number, message: unknown): Promise<unknown> {
    return new Promise((resolve) => {
      this.pending.set(id, resolve)
      this.port.postMessage({ id, message })
    })
    // If the worker exits or ignores the message, the entry stays in pending forever.
  }
}
```

_Fix:_ reject and remove pending requests on timeout, cancellation and connection close.

_Signals:_ `pending-promise-count`, `pending-promises-with-retainers`, `promises-with-stack-trace`, [RPC cancellation tail](/measures/rpc-cancellation-tail).

## ML-11: Reference count imbalance {#ml-11}

A ref-counted resource, such as a text model reference, is acquired more often than it is released. The resource cannot be freed while its count is above zero.

```ts
async function readSymbols(textModelService: ITextModelService, resource: URI): Promise<DocumentSymbol[]> {
  const reference = await textModelService.createModelReference(resource)
  return getSymbols(reference.object.textEditorModel)
  // reference.dispose() is never called, so the model stays loaded.
}
```

_Fix:_ release every acquired reference, usually with `try`/`finally`. Without `finally`, the release is also an [ML-6](#ml-6) risk.

_Signals:_ [model reference balance](/measures/model-reference-balance), [retired resource owners](/measures/retired-resource-owners).

## ML-12: Closure capture {#ml-12}

V8 stores the variables that closures use in a context shared by all closures created in the same scope. A small, long-lived closure therefore keeps large variables alive that only another, short-lived closure needed.

```ts
function attachStatus(editor: ICodeEditor, content: string): number {
  const lines = content.split('\n') // large
  const countLines = () => lines.length // short-lived
  editor.onDidLayoutChange(() => updateStatus()) // long-lived, shares the context that holds lines
  return countLines()
}
```

This example is also an [ML-1](#ml-1) leak because the layout listener is never disposed.

_Fix:_ move large values out of scopes that create long-lived closures, or clear the variable when it is no longer needed.

_Signals:_ `closures-with-references`, `dead-closure-variables`, `named-closure-count`, [retainer cut impact](/measures/retainer-cut-impact).

## ML-13: Process and handle leak {#ml-13}

A native resource is opened and never closed: a child process, file watcher, socket, file descriptor or similar handle. These leaks consume operating-system resources and memory outside the JavaScript heap, so heap measures may not show them.

```ts
function watchSettings(path: string, onChange: () => void): void {
  fs.watch(path, onChange)
  // The returned FSWatcher is never closed. Each call adds a native watcher.
}
```

_Fix:_ keep the handle and close, kill or end it on disposal.

_Signals:_ `file-watcher-count`, `file-descriptor-count`, `process-count`, [libuv handle census](/measures/libuv-handle-census), [Linux process limits](/measures/linux-process-limits).

## Adding a category

Give a new category the next unused number. Codes are never renumbered or reused, so existing references in issues and pull requests remain valid. Keep the example short and focused on the leaking pattern.
