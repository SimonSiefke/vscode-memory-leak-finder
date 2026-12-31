import { join } from 'node:path'
import type { RunTestsOptions } from '../RunTestsOptions/RunTestsOptions.ts'
import { isMemoryCityMeasure } from '../IsMemoryCityMeasure/IsMemoryCityMeasure.ts'
import * as MemoryLeakResultsPath from '../MemoryLeakResultsPath/MemoryLeakResultsPath.ts'

const getResultRelativePath = (dirent: string): string => {
  const fileName = dirent.replace('.js', '.json').replace('.ts', '.json')
  const minimalReproductionName = (process.env.MINIMAL_REPRODUCTION || '').replace(/[\\/]/g, '-')
  if (fileName === 'minimal-reproduction.json' && minimalReproductionName) {
    return join('minimal-reproductions', `${minimalReproductionName}.json`)
  }
  return fileName
}

const getMeasureFolder = (options: RunTestsOptions): string => {
  const {
    inspectExtensions,
    inspectIntegratedBrowser,
    inspectProcess,
    inspectPtyHost,
    inspectSharedProcess,
    measure,
    measureNode,
    measureNodeSubprocess,
  } = options
  if (isMemoryCityMeasure(measure)) {
    return 'memory-city'
  }
  if (measureNodeSubprocess) {
    return join('node-subprocess', measure)
  }
  if (measureNode) {
    return join('node', measure)
  }
  if (inspectSharedProcess) {
    return join('shared-process', measure)
  }
  if (inspectExtensions) {
    return join('extension-host', measure)
  }
  if (inspectPtyHost) {
    return join('pty-host', measure)
  }
  if (inspectIntegratedBrowser) {
    return join('integrated-browser', measure)
  }
  if (inspectProcess) {
    return join('process', inspectProcess.replace(/[\\/]/g, '-'), measure)
  }
  return measure
}

export const getResultPath = (dirent: string, options: RunTestsOptions): string => {
  return join(MemoryLeakResultsPath.memoryLeakResultsPath, getMeasureFolder(options), getResultRelativePath(dirent))
}
