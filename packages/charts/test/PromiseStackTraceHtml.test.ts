import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test } from '@jest/globals'
import { JSDOM } from 'jsdom'
import { findPromiseStackTraceFolders } from '../src/parts/FindPromiseStackTraceFolders/FindPromiseStackTraceFolders.ts'
import { formatStackTrace } from '../src/parts/FormatStackTrace/FormatStackTrace.ts'
import { generatePromiseStackTraceHtmlForFolder } from '../src/parts/GeneratePromiseStackTraceHtmlForFolder/GeneratePromiseStackTraceHtmlForFolder.ts'
import { getCodeFrame } from '../src/parts/GetCodeFrame/GetCodeFrame.ts'
import * as Root from '../src/parts/Root/Root.ts'

const withSource = async (fn: (hash: string, location: string) => Promise<void>) => {
  const sources = join(Root.root, '.vscode-sources')
  await mkdir(sources, { recursive: true })
  const source = await mkdtemp(join(sources, 'promise-code-frame-test-'))
  try {
    await mkdir(join(source, 'src'))
    await writeFile(
      join(source, 'src', 'promise.ts'),
      [
        '// first',
        '// second',
        '// third',
        '// fourth',
        '// fifth',
        '// sixth',
        '// seventh',
        '// eighth',
        'function createPromise() {',
        '\t return new Promise(() => "<pending>")',
        '}',
        '// twelfth',
        '// thirteenth',
      ].join('\n'),
    )
    await fn(basename(source), 'src/promise.ts:10:2')
  } finally {
    await rm(source, { recursive: true, force: true })
  }
}

test('renders seven lines of Babel context and a caret at the zero-based source-map column, using the matching source revision', async () => {
  await withSource(async (hash, location) => {
    const frame = await getCodeFrame(location, hash)
    expect(frame).toContain('// third')
    expect(frame).toContain('// eighth')
    expect(frame).toContain('function createPromise()')
    expect(frame).toContain('> 10 |    return new Promise(() => "<pending>")')
    expect(frame).toContain('    |    ^')
    expect(await getCodeFrame('src/promise.ts:10:9', hash)).toContain('    |           ^')
    expect(frame).toContain('// twelfth')
    expect(frame).not.toContain('// second')
    expect(await getCodeFrame('src/promise.ts:10:0', hash)).toContain('    |    ^')
    expect(await getCodeFrame('src/promise.ts:2:0', hash)).toBe(
      ['  1 | // first', '> 2 | // second', '    | ^', '  3 | // third', '  4 | // fourth'].join('\n'),
    )
    expect(await getCodeFrame(`at createPromise (${location})`, hash)).toBe(frame)
    expect(await getCodeFrame(location, `${hash}-missing`)).toBeNull()
    expect(await getCodeFrame('not a source location', hash)).toBeNull()
  })
})

test('does not guess a source revision when a stack trace has no source hash', async () => {
  await withSource(async (_hash, location) => {
    expect(await getCodeFrame(location)).toBeNull()
  })
})

test('discovers promise folders under the renderer and other process results', async () => {
  const root = await mkdtemp(join(tmpdir(), 'promise-folders-'))
  try {
    const folders = [join(root, 'promisesWithStackTrace'), join(root, 'extension-host', 'promises-with-stack-trace')]
    for (const folder of folders) await mkdir(folder, { recursive: true })
    expect((await findPromiseStackTraceFolders(root)).sort()).toEqual(folders.sort())
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('shortens VS Code installation paths in string and array stack traces', async () => {
  expect(
    formatStackTrace([
      'at t.expandWasmFrames (/home/runner/work/vscode-memory-leak-finder/vscode-memory-leak-finder/.vscode-test/vscode-linux-x64-1.145.0/resources/app/extensions/ms-vscode.js-debug/src/extension.js:79:30168)',
      'at windows (C:\\runner\\vscode\\resources\\app\\extensions\\ms-vscode.js-debug\\src\\extension.js:80:4)',
      'at relative (extensions/example.js:1:2)',
      'at node:internal/process/task_queues:95:5',
      'at unrelated (/tmp/example.js:1:2)',
    ]),
  ).toBe(
    [
      'at t.expandWasmFrames (extensions/ms-vscode.js-debug/src/extension.js:79:30168)',
      'at windows (extensions\\ms-vscode.js-debug\\src\\extension.js:80:4)',
      'at relative (extensions/example.js:1:2)',
      'at node:internal/process/task_queues:95:5',
      'at unrelated (/tmp/example.js:1:2)',
    ].join('\n'),
  )
  expect(formatStackTrace('at first (/opt/vscode/resources/app/out.js:1:2)\nat second (relative.js:3:4)')).toBe(
    'at first (out.js:1:2)\nat second (relative.js:3:4)',
  )
})

test('writes black/red charts and source frames above complete stacks, retaining duplicate locations and escaping source text', async () => {
  await withSource(async (hash) => {
    const root = await mkdtemp(join(tmpdir(), 'promise-report-'))
    try {
      const source = join(root, 'results')
      const target = join(root, 'charts')
      await mkdir(source)
      await mkdir(target)
      await writeFile(
        join(source, 'scenario & growth.json'),
        JSON.stringify({
          promisesWithStackTrace: [
            {
              count: 10,
              delta: 7,
              properties: { first: 1, second: 2 },
              originalStack: ['src/promise.ts:10:0', 'src/caller.ts:20:0'],
              sourcesHash: hash,
            },
            { count: 8, delta: 5, originalStack: `src/promise.ts:10:0\nsrc/other.ts:30:0`, sourcesHash: hash },
            {
              count: 6,
              delta: 3,
              originalStack: [],
              stackTrace: ['at fallback (/home/runner/vscode/resources/app/extensions/example/fallback.js:1:0)'],
            },
            { count: 2, delta: 2, stackTrace: ['</code><img src=x onerror=alert(1)>'] },
          ],
        }),
      )
      await generatePromiseStackTraceHtmlForFolder(source, target, 'promisesWithStackTrace')
      const html = await readFile(join(target, 'index.html'), 'utf8')
      const document = new JSDOM(html).window.document
      const cards = [...document.querySelectorAll('.PromiseItem')]
      expect(html).not.toContain('Initial count (black)')
      expect(html).not.toContain('Increase (red)')
      expect(document.querySelector('.PromiseChartLegend, .InitialSwatch, .GrowthSwatch')).toBeNull()
      expect(cards).toHaveLength(4)
      expect(html).not.toContain('Properties:')
      expect(cards[0].querySelector('.PromiseItemMeta')?.textContent).toContain('Count: 10')
      expect(cards[0].querySelector('.PromiseItemMeta')?.textContent).toContain('Delta: 7')
      expect(document.querySelector('h2')?.textContent).toBe('scenario & growth')
      expect(document.querySelector('.PromiseChart')?.getAttribute('src')).toBe('./scenario%20%26%20growth.svg')
      expect(cards[0].querySelector('.CodeFrame code')?.textContent).toContain('> 10 |    return new Promise(() => "<pending>")')
      expect(cards[0].querySelector('.CodeFrameToken-keyword')?.textContent).toBe('function')
      expect(cards[0].querySelector('.CodeFrameToken-string')?.textContent).toBe('"<pending>"')
      expect([...cards[0].querySelectorAll('.CodeFrameToken-comment')].map((node) => node.textContent)).toContain('// third')
      expect(cards[0].querySelector('.CodeFrameToken-keyword')?.getAttribute('style')).toBeNull()
      const promiseCss = await readFile(join(target, 'promise-stack-traces.css'), 'utf8')
      expect(promiseCss).toContain('.CodeFrameToken-keyword')
      expect(promiseCss).toMatch(/\.CodeBlock a \{\s*font-family: inherit;\s*color: #000;\s*text-decoration: none;\s*\}/)
      expect(promiseCss).toMatch(/\.CodeBlock a:hover \{\s*text-decoration: underline;\s*text-decoration-color: #000;\s*\}/)
      expect(html).not.toContain('<pending>')
      expect(cards[0].querySelector('.CodeFrame code')?.textContent).toContain('    |    ^')
      expect(cards[0].querySelector('.CodeBlock code')?.textContent).toBe(`at src/promise.ts:10:0\nat src/caller.ts:20:0`)
      expect(cards[0].innerHTML.indexOf('class="CodeFrame"')).toBeLessThan(cards[0].innerHTML.indexOf('class="CodeBlock"'))
      expect(cards[1].querySelector('.CodeFrame')).not.toBeNull()
      expect(cards[2].querySelector('h3')?.textContent).toBe('fallback.js:1:0')
      expect(cards[2].querySelector('.CodeFrameUnavailable')).not.toBeNull()
      expect(cards[2].querySelector('.CodeBlock code')?.textContent).toBe('at fallback (extensions/example/fallback.js:1:0)')
      expect(cards[3].querySelector('img')).toBeNull()
      const svg = await readFile(join(target, 'scenario & growth.svg'), 'utf8')
      const chart = new JSDOM(svg, { contentType: 'image/svg+xml' }).window.document
      const chartLabels = [...chart.querySelectorAll('[aria-label="y-axis tick label"] text')]
      expect(chartLabels).toHaveLength(4)
      expect(chartLabels.map((label) => Number(label.getAttribute('x')))).toEqual([0, 0, 0, 0])
      expect(chart.querySelector('[aria-label="rect"] [fill="#000"], [aria-label="rect"] [fill="#000000"]')).not.toBeNull()
      expect(chart.querySelector('[fill="#b22222"], [fill="#B22222"]')).not.toBeNull()
      expect([...chart.querySelectorAll('text')].filter((node) => node.textContent === 'promise.ts:10:0')).toHaveLength(2)
      expect([...chart.querySelectorAll('text')].map((node) => node.textContent)).toEqual(expect.arrayContaining(['10', '8', '6', '2']))
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
}, 30_000)

test('generates source frames for files restored from source maps', async () => {
  const hash = `promise-source-restore-test-${process.pid}-${Date.now()}`
  const sourcesDir = join(Root.root, '.vscode-sources', hash)
  const root = await mkdtemp(join(tmpdir(), 'promise-report-restored-source-'))
  const results = join(root, 'results')
  const target = join(root, 'charts')
  await mkdir(join(sourcesDir, 'src'), { recursive: true })
  await mkdir(results)
  await mkdir(target)
  try {
    await writeFile(join(sourcesDir, 'src', 'quickDiffModel.ts'), 'const restoredSource = true')
    await writeFile(
      join(results, 'css-completion.json'),
      JSON.stringify({
        promisesWithStackTrace: [{ count: 1, delta: 1, originalStack: ['src/quickDiffModel.ts:1:0'], sourcesHash: hash }],
      }),
    )
    await generatePromiseStackTraceHtmlForFolder(results, target, 'promisesWithStackTrace')

    const html = await readFile(join(target, 'index.html'), 'utf8')
    const document = new JSDOM(html).window.document
    expect(document.querySelector('.CodeFrame code')?.textContent).toContain('const restoredSource = true')
    expect(document.querySelector('.CodeFrameUnavailable')).toBeNull()
  } finally {
    await rm(sourcesDir, { recursive: true, force: true })
    await rm(root, { recursive: true, force: true })
  }
})

test('links mapped VS Code frames to their own build revisions and keeps other frames as text', async () => {
  const stable = '661626d0e72f97806550790a98fb87116c9db825'
  const insiders = 'd9cccddf6b34357c58b5bbfb60ea03d4c4d1df65'
  const stack = [
    'src/vs/base/common/event.ts:1391:12',
    '    at async <caller> (src\\vs\\base\\common\\files #1.ts:20:0)',
    'node:internal/process/task_queues:95:5',
    'src/vs/base/../other.ts:1:0',
    'src/vs/editor/common/model/textModel.ts:246:83',
    'src/vs/editor/common/model/textModel.ts:1:0',
    'src/vs/editor/common/model/textModel.ts:0:0',
  ]
  const root = await mkdtemp(join(tmpdir(), 'promise-report-source-links-'))
  const results = join(root, 'results')
  const target = join(root, 'charts')
  await mkdir(results)
  await mkdir(target)
  try {
    await writeFile(
      join(results, 'scenario.json'),
      JSON.stringify([
        { originalStack: stack, originalStackCommits: [stable, insiders, stable, stable, null, 'main', stable] },
        { originalStack: [stack[0]], sourcesHash: stable },
        { stackTrace: [stack[0]], originalStackCommits: [stable] },
      ]),
    )
    await generatePromiseStackTraceHtmlForFolder(results, target, 'promisesWithStackTrace')

    const html = await readFile(join(target, 'index.html'), 'utf8')
    const document = new JSDOM(html).window.document
    const stacks = [...document.querySelectorAll('.CodeBlock code')]
    expect(stacks[0].textContent).toBe(formatStackTrace(stack))
    expect([...document.querySelectorAll('.CodeBlock a')].map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [`at ${stack[0]}`, `https://github.com/microsoft/vscode/blob/${stable}/src/vs/base/common/event.ts#L1391`],
      [stack[1].trimStart(), `https://github.com/microsoft/vscode/blob/${insiders}/src/vs/base/common/files%20%231.ts#L20`],
    ])
    expect(stacks.slice(1).map((code) => code.textContent)).toEqual([`at ${stack[0]}`, `at ${stack[0]}`])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
