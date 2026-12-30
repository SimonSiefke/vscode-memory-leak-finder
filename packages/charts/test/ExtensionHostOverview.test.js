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
  getProcessOverviewHtml,
  generateProcessOverview,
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

test('pty-host overview links root measures and scenario drill-downs together', async () => {
  const chartsRoot = await mkdtemp(join(tmpdir(), 'pty-host-overview-'))
  try {
    const ptyHostPath = join(chartsRoot, 'pty-host')
    await mkdir(join(ptyHostPath, 'named-function-count-3'), { recursive: true })
    await writeFile(join(ptyHostPath, 'array-count.svg'), '')
    await writeFile(join(ptyHostPath, 'function-count.svg'), '')
    await writeFile(join(ptyHostPath, 'named-function-count-3', 'terminal-create.svg'), '')

    const hasPtyHostOverview = await generateProcessOverview(chartsRoot, 'pty-host')
    const overview = getOverviewHtml(['heap-size.svg'], false, false, hasPtyHostOverview)
    const html = await (await import('node:fs/promises')).readFile(join(ptyHostPath, 'index.html'), 'utf8')

    expect(overview).toContain('<a href="./pty-host/index.html">PTY host charts</a>')
    expect(html).toContain('<title>VS Code PTY Host Memory Charts</title>')
    expect(html).toContain('src="./array-count.svg" alt="Array count chart"')
    expect(html).toContain('src="./function-count.svg" alt="Function count chart"')
    expect(html).toContain('href="./named-function-count-3/index.html">named-function-count-3</a>')
    expect(html).toContain('src="./named-function-count-3/terminal-create.svg"')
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
  expect(html).toContain('src="./array-count/base.svg" alt="Extension Host array count chart for the base scenario"')
  expect(html).toContain('href="./function-count/index.html">function-count</a>')
  expect(html).toContain('src="./function-count/base.svg" alt="Extension Host function count chart for the base scenario"')
  expect(html).toContain('href="../index.html">All process charts</a>')
  expect(html).not.toContain('detached-dom-node-count')
})

test('extension-host overview escapes labels and encodes relative links', () => {
  const html = getExtensionHostOverviewHtml([{ folder: 'array count & size', files: ['base.svg'] }])

  expect(html).toContain('href="./array%20count%20%26%20size/index.html">array count &amp; size</a>')
  expect(html).toContain('src="./array%20count%20%26%20size/base.svg"')
})

test('process overview labels direct charts and only links available drill-downs', () => {
  const html = getProcessOverviewHtml(
    'PTY Host',
    [{ folder: 'named-function-count-3', files: ['terminal-execute.svg'] }],
    ['array-count.svg'],
  )

  expect(html).toContain('src="./array-count.svg" alt="Array count chart"')
  expect(html).toContain('href="./named-function-count-3/index.html">named-function-count-3</a>')
  expect(html).toContain(
    'src="./named-function-count-3/terminal-execute.svg" alt="PTY Host named function count 3 chart for the terminal-execute scenario"',
  )
  expect(html).not.toContain('function-count/index.html')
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
