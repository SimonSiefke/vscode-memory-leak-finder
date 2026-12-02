const url = new URL('../../../../devtools-protocol/src/index.js', import.meta.url).toString()
const module = await import(url)

const {
  DevtoolsProtocolAccessibility,
  DevtoolsProtocolDomDebugger,
  DevtoolsProtocolErrorCodes,
  DevtoolsProtocolHeapProfiler,
  DevtoolsProtocolMemory,
  DevtoolsProtocolPage,
  DevtoolsProtocolPerformance,
  DevtoolsProtocolProfiler,
  DevtoolsProtocolRuntime,
  DevtoolsProtocolTarget,
  DevtoolsProtocolTracing,
} = module

export {
  DevtoolsProtocolAccessibility,
  DevtoolsProtocolHeapProfiler,
  DevtoolsProtocolPage,
  DevtoolsProtocolPerformance,
  DevtoolsProtocolProfiler,
  DevtoolsProtocolRuntime,
  DevtoolsProtocolTarget,
  DevtoolsProtocolMemory,
  DevtoolsProtocolDomDebugger,
  DevtoolsProtocolErrorCodes,
  DevtoolsProtocolTracing,
}
