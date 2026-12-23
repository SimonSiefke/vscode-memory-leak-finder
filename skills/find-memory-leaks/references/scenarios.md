# Scenarios for npm packages and Node.js

Read `packages/node-e2e/README.md` in the checkout for all options. `npm run e2e:node -- --help` lists them, and
`--list` prints the existing scenarios. Look at one that is close to what you need.

| Folder in `packages/node-e2e` | For                     | Names                                  |
| ----------------------------- | ----------------------- | -------------------------------------- |
| `scenarios`                   | Node.js core APIs       | `<file>` or `<file>/<key>`             |
| `scenarios/bun`               | APIs of Bun             | `bun-<file>/<key>`, with `e2e:bun`     |
| `scenarios/npm`               | npm packages in Node.js | `npm-<file>/<key>`, only when selected |
| `scenarios/browser`           | npm packages in Chrome  | `npm-<file>/<key>`, only when selected |

## Example

A shortened version of `scenarios/npm/ws.ts`:

```ts
import { waitForClose } from '../../src/helpers.ts'

export const packages = { ws: '8.23.4' }
let WebSocket: any
let WebSocketServer: any
let server: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ WebSocket, WebSocketServer } = await importPackage('ws'))
  server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await new Promise((resolve) => server.once('listening', resolve))
}
export const scenarios = {
  'plain-client-close': {
    run: async () => {
      const client = new WebSocket(`ws://127.0.0.1:${server.address().port}`)
      client.once('open', () => client.close())
      await waitForClose(client)
    },
  },
}
```

- `packages` has exact versions. Use the latest release, so that the result is about current code.
- `load` runs once and gets the packages. Don't import them at the top of the file: `--list` must work without
  installing anything.
- `run` is one cycle. `setup`, `teardown` and `skip` are optional.
- Browser scenarios list import paths in `imports` when they differ from the package name, such as `chart.js/auto`.
  Remove every element that the scenario adds to the page.

Packages are installed without install scripts. Their code still runs on this computer with the user's permissions, so
only measure packages that the user named or that are well known.

## Rules for a scenario you can trust

- **Await the end of the operation**, such as the `close` event of the server side as well. A fixed delay measures
  timing instead of leaks.
- **Clean up like an application would.** A missing `destroy()` in the scenario is not a leak in the package.
  It can be a scenario of its own, if the documentation says that cleanup is optional.
- **Keep shared things in `load` or `setup`.** Most leaks need something that outlives the cycle: one server, one
  agent, one stream. `longLivedSignal` in `src/helpers.ts` is a signal that is never aborted.
- **Don't collect results** in arrays or closures outside of `run`.
- **Use local servers on port 0.** Don't call services on the internet.
- **Use different file names** per scenario, because the scenarios of a group share a working directory.

## Combinations that found real leaks

- A long-lived `signal` passed to many short operations
- The connection is refused, the port is in use, or the command does not exist
- The other side answers early, never answers, or disconnects first
- The operation is closed while it is still connecting, resolving or waiting for input
- A timeout is set, and the parent is destroyed instead of the child
- The same target, agent, credentials or input stream is used again
- A response body that nobody reads

## When something grows

Growing scenarios are measured a second time with a longer wait before they are reported. To look at one closely:

```sh
npm run e2e:node -- --only '^npm-ws/plain-client-close$' --group 1 --runs 51 --keep-snapshots
```

Results are JSON files in `.vscode-memory-leak-finder-results/node/named-function-count3`, with the count, the delta and
the source location of every growing function.
