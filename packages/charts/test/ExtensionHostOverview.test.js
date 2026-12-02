import { expect, test } from '@jest/globals'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  generateExtensionHostOverview,
  getChartAlt,
  getFolderContentHtml,
  getExtensionHostOverviewHtml,
  getOverviewHtml,
} from '../src/parts/GenerateIndexHtml/GenerateIndexHtml.ts'

test('extension-host root charts are linked from the process overview', async () => {
  const chartsRoot = await mkdtemp(join(tmpdir(), 'extension-host-overview-'))
  try {
    const extensionHostPath = join(chartsRoot, 'extension-host')
    await mkdir(extensionHostPath)
    await writeFile(join(extensionHostPath, 'array-count.svg'), '')

    const hasExtensionHostOverview = await generateExtensionHostOverview(chartsRoot)
    const html = getOverviewHtml(['heap-size.svg'], false, hasExtensionHostOverview)

    expect(html).toContain('<a href="./extension-host/index.html">Extension host charts</a>')
  } finally {
    await rm(chartsRoot, { recursive: true, force: true })
  }
})

test('extension-host overview links only to generated measure chart folders', () => {
  const html = getExtensionHostOverviewHtml([
    { folder: 'array-count', files: ['base.svg'] },
    { folder: 'function-count', files: ['base.svg'] },
  ])

  expect(html).toContain('<title>VS Code Extension Host Memory Charts</title>')
  expect(html).toContain('href="./array-count/index.html">array-count</a>')
  expect(html).toContain('src="./array-count/base.svg" alt="Extension host array count chart for the base scenario"')
  expect(html).toContain('href="./function-count/index.html">function-count</a>')
  expect(html).toContain('src="./function-count/base.svg" alt="Extension host function count chart for the base scenario"')
  expect(html).toContain('href="../index.html">All process charts</a>')
  expect(html).not.toContain('detached-dom-node-count')
})

test('extension-host overview escapes labels and encodes relative links', () => {
  const html = getExtensionHostOverviewHtml([{ folder: 'array count & size', files: ['base.svg'] }])

  expect(html).toContain('href="./array%20count%20%26%20size/index.html">array count &amp; size</a>')
  expect(html).toContain('src="./array%20count%20%26%20size/base.svg"')
})

test('chart images describe the measure and scenario instead of repeating the file name', () => {
  const overview = getOverviewHtml(['detached-dom-node-count.svg'], false, false)
  expect(overview).toContain('alt="Detached dom node count chart"')

  const folderPage = getFolderContentHtml('heap-snapshot-memory', ['activity-bar-toggle.svg', 'styles.css'])
  expect(folderPage).toContain('alt="Heap snapshot memory chart for the activity-bar-toggle scenario"')

  const singleColumnPage = getFolderContentHtml('named-function-count-3', ['editor-open.svg'])
  expect(singleColumnPage).toContain('alt="Named function count 3 chart for the editor-open scenario"')

  const labeledPage = getFolderContentHtml('cpu-performance-counters', ['editor-open.svg'])
  expect(labeledPage).toContain('alt="Cpu performance counters chart for the editor-open scenario"')

  expect(getChartAlt('a&b".svg', 'x')).toBe('X chart for the a&amp;b&quot; scenario')
})
