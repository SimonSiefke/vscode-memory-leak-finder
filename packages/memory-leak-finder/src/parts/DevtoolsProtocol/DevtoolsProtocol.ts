const url = new URL('../../../../devtools-protocol/src/index.js', import.meta.url).toString()
const module = await import(url)

const {
  DevtoolsProtocolAccessibility,
  DevtoolsProtocolDomDebugger,
  DevtoolsProtocolErrorCodes,
  DevtoolsProtocolHeapProfiler,
  DevtoolsProtocolLayerTree,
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
  DevtoolsProtocolLayerTree,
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
