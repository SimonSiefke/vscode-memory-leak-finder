import type { Scenario } from '../../src/types.ts'

export const packages = { 'vscode-jsonrpc': '10.0.2' }
export const imports = ['vscode-jsonrpc/browser']

let rpc: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  const module = await importPackage('vscode-jsonrpc/browser')
  rpc = module.createMessageConnection ? module : module.default
}

// A language server in a worker. It stays when a client disconnects, because a worker can't exit on the exit notification.
const code = `onmessage = ({ data }) => postMessage({ jsonrpc: '2.0', id: data.id, result: data.params })`

const createWorker = () => {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
  const worker = new Worker(url)
  URL.revokeObjectURL(url)
  return worker
}

const connect = async (worker: Worker) => {
  const connection = rpc.createMessageConnection(new rpc.BrowserMessageReader(worker), new rpc.BrowserMessageWriter(worker))
  connection.listen()
  await connection.sendRequest('echo', { a: 1 })
  connection.end()
  connection.dispose()
}

let worker: Worker

export const scenarios: Record<string, Scenario> = {
  // What a language client does with one worker when it is stopped and started again.
  'worker-reconnect': {
    setup() {
      worker = createWorker()
    },
    run: () => connect(worker),
    teardown: () => worker.terminate(),
  },
  'new-worker': {
    async run() {
      const current = createWorker()
      await connect(current)
      current.terminate()
    },
  },
}
