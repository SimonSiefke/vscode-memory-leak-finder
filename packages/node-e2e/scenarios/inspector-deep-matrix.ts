import inspector from 'node:inspector'
import promises from 'node:inspector/promises'
import vm from 'node:vm'
import { Worker } from 'node:worker_threads'
import { ignoreError, nextEvent, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = [
  'console-context',
  'disconnect-debugger',
  'disconnect-debugger-breakpoint',
  'disconnect-heap-object-tracking',
  'disconnect-heap-sampling',
  'disconnect-runtime-binding',
  'disconnect-runtime-objects',
  'disconnect-worker',
  'heap-snapshot',
  'session-add-remove-binding',
  'session-call-function',
  'session-compile-run-script',
  'session-console-messages',
  'session-debugger-async-stacks',
  'session-debugger-blackbox',
  'session-debugger-breakpoint',
  'session-debugger-breakpoint-left',
  'session-debugger-context',
  'session-debugger-enable',
  'session-debugger-script-parsed',
  'session-evaluate',
  'session-evaluate-await',
  'session-evaluate-error',
  'session-evaluate-object',
  'session-evaluate-object-group',
  'session-evaluate-repl-mode',
  'session-evaluate-return-by-value',
  'session-evaluate-unique',
  'session-global-lexical-names',
  'session-heap-object-id',
  'session-heap-object-tracking',
  'session-heap-sampling',
  'session-node-worker',
  'session-schema-domains',
  'shared-session-add-remove-binding',
  'shared-session-call-function',
  'shared-session-compile-run-script',
  'shared-session-console-messages',
  'shared-session-debugger-async-stacks',
  'shared-session-debugger-blackbox',
  'shared-session-debugger-breakpoint',
  'shared-session-debugger-breakpoint-left',
  'shared-session-debugger-context',
  'shared-session-debugger-enable',
  'shared-session-debugger-script-parsed',
  'shared-session-evaluate',
  'shared-session-evaluate-await',
  'shared-session-evaluate-error',
  'shared-session-evaluate-object',
  'shared-session-evaluate-object-group',
  'shared-session-evaluate-repl-mode',
  'shared-session-evaluate-return-by-value',
  'shared-session-evaluate-unique',
  'shared-session-global-lexical-names',
  'shared-session-heap-object-id',
  'shared-session-heap-object-tracking',
  'shared-session-heap-sampling',
  'shared-session-node-worker',
  'shared-session-schema-domains',
]

export const scenarios: Record<string, Scenario> = {}
type Session = promises.Session
const i = inspector as any

// Each domain is used from a new session that is disconnected, and from one session that stays connected.
const evaluate = (expression: string, extra = {}) => ({ expression, ...extra })
const uses: Record<string, (session: any) => unknown> = {
  connect: noop,
  evaluate: (session) => session.post('Runtime.evaluate', evaluate('1')),
  'evaluate-unique': (session) => session.post('Runtime.evaluate', evaluate(`${Math.random()}`)),
  'evaluate-object': async (session) => {
    const { result } = await session.post('Runtime.evaluate', evaluate('({ a: [1] })'))
    await session.post('Runtime.getProperties', { objectId: result.objectId, generatePreview: true })
    await session.post('Runtime.releaseObject', { objectId: result.objectId })
  },
  'evaluate-object-group': async (session) => {
    await session.post('Runtime.evaluate', evaluate('({ a: [1] })', { objectGroup: 'a', generatePreview: true }))
    await session.post('Runtime.releaseObjectGroup', { objectGroup: 'a' })
  },
  'evaluate-error': async (session) => {
    await session.post('Runtime.evaluate', evaluate('throw new Error("stop")', { objectGroup: 'a' }))
    await session.post('Runtime.releaseObjectGroup', { objectGroup: 'a' })
  },
  'evaluate-await': (session) => session.post('Runtime.evaluate', evaluate('Promise.resolve(1)', { awaitPromise: true })),
  'evaluate-repl-mode': (session) => session.post('Runtime.evaluate', evaluate('let a = 1; await a', { replMode: true })),
  'evaluate-return-by-value': (session) => session.post('Runtime.evaluate', evaluate('({ a: 1 })', { returnByValue: true })),
  'call-function': async (session) => {
    const { result } = await session.post('Runtime.evaluate', evaluate('globalThis'))
    await session.post('Runtime.callFunctionOn', { functionDeclaration: 'function () { return 1 }', objectId: result.objectId })
    await session.post('Runtime.releaseObject', { objectId: result.objectId })
  },
  'compile-run-script': async (session) => {
    await session.post('Runtime.enable')
    const { scriptId } = await session.post('Runtime.compileScript', { expression: '1', sourceURL: 'a.js', persistScript: true })
    await session.post('Runtime.runScript', { scriptId })
    await session.post('Runtime.disable')
  },
  'add-remove-binding': async (session) => {
    await session.post('Runtime.enable')
    await session.post('Runtime.addBinding', { name: 'nodeE2EBinding' })
    await session.post('Runtime.removeBinding', { name: 'nodeE2EBinding' })
    await session.post('Runtime.disable')
  },
  'global-lexical-names': (session) => session.post('Runtime.globalLexicalScopeNames'),
  'invalid-method': (session) => ignoreError(() => session.post('Invalid.method')),
  'runtime-enable': async (session) => {
    await session.post('Runtime.enable')
    await session.post('Runtime.disable')
  },
  'console-messages': async (session) => {
    await session.post('Runtime.enable')
    i.console.log('a', { b: 1 })
    await session.post('Runtime.discardConsoleEntries')
    await session.post('Runtime.disable')
  },
  'runtime-context-created': async (session) => {
    await session.post('Runtime.enable')
    vm.runInNewContext('1')
    await session.post('Runtime.disable')
  },
  'debugger-enable': async (session) => {
    await session.post('Debugger.enable')
    await session.post('Debugger.disable')
  },
  'debugger-script-parsed': async (session) => {
    await session.post('Debugger.enable')
    new vm.Script(`(() => ${Math.random()})`).runInThisContext()
    await session.post('Debugger.disable')
  },
  'debugger-context': async (session) => {
    await session.post('Debugger.enable')
    vm.runInNewContext('(() => 1)()')
    await session.post('Debugger.disable')
  },
  'debugger-breakpoint': async (session) => {
    await session.post('Debugger.enable')
    const { breakpointId } = await session.post('Debugger.setBreakpointByUrl', { lineNumber: 0, url: 'missing.js' })
    await session.post('Debugger.removeBreakpoint', { breakpointId })
    await session.post('Debugger.disable')
  },
  'debugger-breakpoint-left': async (session) => {
    await session.post('Debugger.enable')
    await session.post('Debugger.setBreakpointByUrl', { lineNumber: 0, urlRegex: `missing-${Math.random()}` })
    await session.post('Debugger.disable')
  },
  'debugger-async-stacks': async (session) => {
    await session.post('Debugger.enable')
    await session.post('Debugger.setAsyncCallStackDepth', { maxDepth: 10 })
    await new Promise((resolve) => setImmediate(resolve))
    await session.post('Debugger.setAsyncCallStackDepth', { maxDepth: 0 })
    await session.post('Debugger.disable')
  },
  'debugger-blackbox': async (session) => {
    await session.post('Debugger.enable')
    await session.post('Debugger.setBlackboxPatterns', { patterns: ['a'] })
    await session.post('Debugger.disable')
  },
  'cpu-profile': async (session) => {
    await session.post('Profiler.enable')
    await session.post('Profiler.start')
    await session.post('Profiler.stop')
    await session.post('Profiler.disable')
  },
  'cpu-profile-unstopped': async (session) => {
    await session.post('Profiler.enable')
    await session.post('Profiler.start')
    await session.post('Profiler.disable')
  },
  'precise-coverage': async (session) => {
    await session.post('Profiler.enable')
    await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true })
    await session.post('Profiler.takePreciseCoverage')
    await session.post('Profiler.stopPreciseCoverage')
    await session.post('Profiler.disable')
  },
  'best-effort-coverage': async (session) => {
    await session.post('Profiler.enable')
    await session.post('Profiler.getBestEffortCoverage')
    await session.post('Profiler.disable')
  },
  'console-profile': async (session) => {
    await session.post('Profiler.enable')
    i.console.profile('a')
    i.console.profileEnd('a')
    await session.post('Profiler.disable')
  },
  'heap-sampling': async (session) => {
    await session.post('HeapProfiler.startSampling')
    await session.post('HeapProfiler.stopSampling')
  },
  'heap-object-tracking': async (session) => {
    await session.post('HeapProfiler.enable')
    await session.post('HeapProfiler.startTrackingHeapObjects', { trackAllocations: false })
    await session.post('HeapProfiler.stopTrackingHeapObjects')
    await session.post('HeapProfiler.disable')
  },
  'heap-object-id': async (session) => {
    const { result } = await session.post('Runtime.evaluate', evaluate('({})'))
    const { heapSnapshotObjectId } = await session.post('HeapProfiler.getHeapObjectId', { objectId: result.objectId })
    await ignoreError(() => session.post('HeapProfiler.getObjectByHeapObjectId', { objectId: heapSnapshotObjectId, objectGroup: 'a' }))
    await session.post('Runtime.releaseObjectGroup', { objectGroup: 'a' })
    await session.post('Runtime.releaseObject', { objectId: result.objectId })
  },
  'schema-domains': (session) => session.post('Schema.getDomains'),
  'node-tracing': (session) => ignoreError(() => session.post('NodeTracing.getCategories')),
  'node-worker': async (session) => {
    await session.post('NodeWorker.enable', { waitForDebuggerOnStart: false })
    const worker = new Worker('', { eval: true })
    await nextEvent(worker, 'exit')
    await session.post('NodeWorker.disable')
  },
  network: async (session) => {
    await ignoreError(() => session.post('Network.enable'))
    i.Network?.requestWillBeSent({
      requestId: `${Math.random()}`,
      timestamp: 1,
      wallTime: 1,
      request: { url: 'http://localhost', method: 'GET', headers: {} },
    })
    await ignoreError(() => session.post('Network.disable'))
  },
  'notification-listener': async (session) => {
    const listener = () => {}
    session.on('inspectorNotification', listener)
    await session.post('Runtime.enable')
    await session.post('Runtime.disable')
    session.off('inspectorNotification', listener)
  },
}
let shared: Session
for (const [name, use] of Object.entries(uses)) {
  scenarios[`session-${name}`] = {
    async run() {
      const session = new promises.Session()
      session.connect()
      try {
        await use(session)
      } finally {
        session.disconnect()
      }
    },
  }
  scenarios[`shared-session-${name}`] = {
    setup() {
      if (shared) return
      shared = new promises.Session()
      shared.setMaxListeners(0)
      shared.connect()
    },
    run: () => use(shared),
  }
}
const left: Record<string, (session: any) => unknown> = {
  runtime: (session) => session.post('Runtime.enable'),
  'runtime-objects': (session) => session.post('Runtime.evaluate', evaluate('({ a: 1 })')),
  'runtime-binding': async (session) => {
    await session.post('Runtime.enable')
    await session.post('Runtime.addBinding', { name: 'nodeE2ELeft' })
  },
  'pending-promise': (session) => {
    void ignoreError(() => session.post('Runtime.evaluate', evaluate('new Promise(() => {})', { awaitPromise: true })))
  },
  debugger: (session) => session.post('Debugger.enable'),
  'debugger-breakpoint': async (session) => {
    await session.post('Debugger.enable')
    await session.post('Debugger.setBreakpointByUrl', { lineNumber: 0, url: 'missing.js' })
  },
  'cpu-profile': async (session) => {
    await session.post('Profiler.enable')
    await session.post('Profiler.start')
  },
  coverage: async (session) => {
    await session.post('Profiler.enable')
    await session.post('Profiler.startPreciseCoverage', { callCount: true })
  },
  'heap-sampling': (session) => session.post('HeapProfiler.startSampling'),
  'heap-object-tracking': (session) => session.post('HeapProfiler.startTrackingHeapObjects'),
  network: (session) => ignoreError(() => session.post('Network.enable')),
  worker: (session) => session.post('NodeWorker.enable', { waitForDebuggerOnStart: false }),
}
for (const [name, use] of Object.entries(left)) {
  // Disconnecting without disabling anything first, like a debugger that crashed.
  scenarios[`disconnect-${name}`] = {
    async run() {
      const session = new promises.Session()
      session.connect()
      await use(session)
      session.disconnect()
    },
  }
}
scenarios['console-without-session'] = { run: () => i.console.log('a', { b: 1 }) }
scenarios['console-context'] = { run: () => i.console.context(`${Math.random()}`) }
scenarios['url'] = { run: () => inspector.url() }
scenarios['heap-snapshot'] = {
  async run() {
    const session = new promises.Session()
    session.connect()
    session.on('HeapProfiler.addHeapSnapshotChunk', noop)
    await session.post('HeapProfiler.takeHeapSnapshot')
    session.disconnect()
  },
}
