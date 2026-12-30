import { execFile } from 'node:child_process'
import { access, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import escapeHtml from 'escape-html'
import * as Charts from '../Charts/Charts.ts'
import * as GetChartConfig from '../GetChartConfig/GetChartConfig.ts'
import { getHighlightLabels } from '../GetHighlightLabels/GetHighlightLabels.ts'
import { launchChartWorker } from '../LaunchChartWorker/LaunchChartWorker.ts'
import * as Root from '../Root/Root.ts'

const visitors = Object.values(Charts).map((value) => {
  return {
    fn: value.createChart,
    getData: value.getData,
    // @ts-expect-error
    multiple: value.multiple,
    name: value.name,
    // @ts-expect-error
    skip: value.skip,
  }
})

const execFileAsync = promisify(execFile)

const getComparisonBasePath = (
  highlightChangesPath: string | undefined,
  basePathInfo: { readonly processType: string },
): string | undefined => {
  if (!highlightChangesPath) {
    return undefined
  }
  if (basePathInfo.processType === 'main') {
    return highlightChangesPath
  }
  return join(highlightChangesPath, basePathInfo.processType)
}

const getComparisonData = async (visitor: any, comparisonBasePath: string | undefined): Promise<any[]> => {
  if (!comparisonBasePath) {
    return []
  }
  return visitor.getData(comparisonBasePath)
}

const getComparisonDataByFilename = (comparisonData: readonly any[]): Map<string, readonly any[]> => {
  const comparisonDataByFilename = new Map<string, readonly any[]>()
  for (const item of comparisonData) {
    if (item.filename && item.data) {
      comparisonDataByFilename.set(item.filename, item.data)
    }
  }
  return comparisonDataByFilename
}

export const getMapAndSetSizeChartPath = (processType: string, chartName: string, filename: string): string => {
  return join(Root.root, '.vscode-charts', 'map-and-set-size', `${processType}-${chartName}-${filename}.svg`)
}

export const cleanMapAndSetSizeCharts = async (chartsRoot: string): Promise<void> => {
  await rm(join(chartsRoot, 'map-and-set-size'), { recursive: true, force: true })
  let entries
  try {
    entries = await readdir(chartsRoot, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return
    }
    throw error
  }
  const processTypes = ['main', 'node', 'bun', 'shared-process', 'extension-host', 'pty-host', 'integrated-browser']
  const chartNames = ['map-size', 'set-size']
  const staleFiles = entries.filter(
    (entry) =>
      entry.isFile() &&
      entry.name.endsWith('.svg') &&
      processTypes.some((processType) => chartNames.some((chartName) => entry.name.startsWith(`${processType}-${chartName}-`))),
  )
  await Promise.all(staleFiles.map((entry) => rm(join(chartsRoot, entry.name), { force: true })))
}

export const generateCharts = async () => {
  await cleanMapAndSetSizeCharts(join(Root.root, '.vscode-charts'))
  await Promise.all([
    rm(join(Root.root, '.vscode-charts', 'map-size'), { recursive: true, force: true }),
    rm(join(Root.root, '.vscode-charts', 'set-size'), { recursive: true, force: true }),
    ...['', 'node', 'bun', 'shared-process', 'extension-host', 'pty-host', 'integrated-browser'].flatMap((processType) =>
      ['string-object-bytes', 'string-object-count'].map((chartName) =>
        rm(join(Root.root, '.vscode-charts', processType, chartName), { recursive: true, force: true }),
      ),
    ),
  ])
  await using rpc = await launchChartWorker()
  const config = GetChartConfig.getChartConfig()

  // Generate charts for all process types
  const basePaths = [
    { isNode: false, path: join(Root.root, '.vscode-memory-leak-finder-results'), processType: 'main' },
    { isNode: true, path: join(Root.root, '.vscode-memory-leak-finder-results', 'node'), processType: 'node' },
    { isNode: false, path: join(Root.root, '.vscode-memory-leak-finder-results', 'bun'), processType: 'bun' },
    { isNode: false, path: join(Root.root, '.vscode-memory-leak-finder-results', 'shared-process'), processType: 'shared-process' },
    { isNode: false, path: join(Root.root, '.vscode-memory-leak-finder-results', 'extension-host'), processType: 'extension-host' },
    { isNode: false, path: join(Root.root, '.vscode-memory-leak-finder-results', 'pty-host'), processType: 'pty-host' },
    { isNode: false, path: join(Root.root, '.vscode-memory-leak-finder-results', 'integrated-browser'), processType: 'integrated-browser' },
  ]

  for (const basePathInfo of basePaths) {
    for (const visitor of visitors) {
      if (visitor.skip) {
        continue
      }

      const data = await visitor.getData(basePathInfo.path)
      if (data.length === 0) {
        continue
      }
      const comparisonBasePath = getComparisonBasePath(config.highlightChangesPath, basePathInfo)
      const shouldHighlightChanges = Boolean(comparisonBasePath)
      const comparisonData = await getComparisonData(visitor, comparisonBasePath)

      const chartMetaData = visitor.fn()
      if (visitor.multiple) {
        const comparisonDataByFilename = getComparisonDataByFilename(comparisonData)
        for (let i = 0; i < data.length; i++) {
          const item = data[i]
          // Check if item has filename metadata (new structure) or is just data array (old structure)
          const chartData = item.data || item
          const filename = item.filename || i.toString()
          const comparisonChartData = comparisonDataByFilename.get(filename) || []

          if (chartData.length > 0 || item.status) {
            const svg =
              chartData.length === 0
                ? `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="90"><rect width="1200" height="90" fill="white"/><text x="20" y="45" font-family="sans-serif" font-size="16">${escapeHtml(item.status)}</text></svg>`
                : await rpc.invoke('Chart.create', chartData, {
                    ...chartMetaData,
                    compress: config.compress,
                    highlightLabels: getHighlightLabels(chartData, comparisonChartData, shouldHighlightChanges),
                    omittedEntryCount: item.omittedEntryCount || 0,
                  })
            let outPath
            if (visitor.name === 'map-size' || visitor.name === 'set-size') {
              outPath = getMapAndSetSizeChartPath(basePathInfo.processType, visitor.name, filename)
            } else if (basePathInfo.isNode) {
              if (visitor.name === 'named-function-count-3') {
                outPath = join(Root.root, '.vscode-charts', 'node', 'named-function-count-3', `${filename}.svg`)
              } else {
                outPath = join(Root.root, '.vscode-charts', 'node', visitor.name, `${filename}.svg`)
              }
            } else if (basePathInfo.processType === 'main') {
              outPath = join(Root.root, '.vscode-charts', `${visitor.name}/${filename}.svg`)
            } else {
              outPath = join(Root.root, '.vscode-charts', basePathInfo.processType, visitor.name, `${filename}.svg`)
            }
            await mkdir(dirname(outPath), { recursive: true })
            await writeFile(outPath, svg)
          }
        }
      } else {
        const svg = await rpc.invoke('Chart.create', data, {
          ...chartMetaData,
          compress: config.compress,
          highlightLabels: getHighlightLabels(data, comparisonData, shouldHighlightChanges),
        })
        let outPath
        if (basePathInfo.isNode) {
          outPath = join(Root.root, '.vscode-charts', 'node', `${visitor.name}.svg`)
        } else if (basePathInfo.processType === 'main') {
          outPath = join(Root.root, '.vscode-charts', `${visitor.name}.svg`)
        } else {
          outPath = join(Root.root, '.vscode-charts', basePathInfo.processType, `${visitor.name}.svg`)
        }
        await mkdir(dirname(outPath), { recursive: true })
        await writeFile(outPath, svg)
      }
    }
  }

  const memoryCityResults = join(Root.root, '.vscode-memory-leak-finder-results', 'memory-city')
  try {
    await access(memoryCityResults)
    await execFileAsync(process.execPath, [
      join(Root.root, 'packages', 'visualizations', 'src', 'generate.ts'),
      '--revision',
      `${process.env.MEMORY_CITY_REVISION_LABEL || 'Current revision'}=${memoryCityResults}`,
      '--scenario',
      process.env.MEMORY_CITY_SCENARIO || 'VS Code memory scenario',
      '--assets',
      join(Root.root, 'packages', 'visualizations', 'dist'),
      '--out',
      join(Root.root, '.vscode-charts', 'memory-city'),
    ])
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error
    }
  }

  const trackedEverythingResults = join(Root.root, '.vscode-memory-leak-finder-results', 'tracked-everything')
  try {
    await access(trackedEverythingResults)
    await execFileAsync(process.execPath, [
      join(Root.root, 'packages', 'visualizations', 'src', 'generateTrackedEverything.ts'),
      '--results',
      trackedEverythingResults,
      '--assets',
      join(Root.root, 'packages', 'visualizations', 'dist'),
      '--out',
      join(Root.root, '.vscode-charts', 'tracked-everything'),
    ])
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error
    }
  }
}
