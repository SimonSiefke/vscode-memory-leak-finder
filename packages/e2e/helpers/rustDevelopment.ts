import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import type { TestContext } from '../types.ts'

const exec = promisify(execFile)
const fixtures = join(import.meta.dirname, '../fixtures/rust-development')
const windows = process.platform === 'win32'

const listFixtureFiles = async (directory: string): Promise<string[]> => {
  const dirents = await readdir(directory, { withFileTypes: true })
  const files: string[] = []
  for (const dirent of dirents) {
    const absolutePath = join(directory, dirent.name)
    if (dirent.isDirectory()) {
      files.push(...(await listFixtureFiles(absolutePath)))
    } else {
      files.push(relative(fixtures, absolutePath).replaceAll('\\', '/'))
    }
  }
  return files
}

export const findCargo = async (): Promise<string> => {
  const candidates = process.env.RUST_E2E_CARGO
    ? [process.env.RUST_E2E_CARGO]
    : ['cargo', join(process.env.CARGO_HOME || join(homedir(), '.cargo'), 'bin', windows ? 'cargo.exe' : 'cargo')]
  for (const command of candidates) {
    try {
      await exec(command, ['--version'])
      return command
    } catch {
      // Try the next location, e.g. the rustup default when cargo is not on PATH.
    }
  }
  throw new Error(
    'Rust development scenarios require cargo (stable toolchain with rust-src and rustfmt); set RUST_E2E_CARGO to its executable',
  )
}

export const cargo = async (context: TestContext, args: string[]): Promise<string> => {
  const command = await findCargo()
  const { stdout } = await exec(command, args, { cwd: context.Workspace.getWorkspacePath(), maxBuffer: 10 * 1024 * 1024 })
  return stdout
}

const quote = (value: string): string => (windows ? `'${value.replaceAll("'", "''")}'` : `'${value.replaceAll("'", "'\\''")}'`)

// rust-analyzer prefixes its code lens titles with text-presentation glyphs; locators match the exact text.
export const codeLens = {
  run: '\u25B6\uFE0E Run',
  runTests: '\u25B6\uFE0E Run Tests',
  debug: '\u2699\uFE0E Debug',
} as const

const isTerminalVisible = `Boolean(document.querySelector('.terminal.xterm')?.checkVisibility())`
const isDebugging = `Boolean(document.querySelector('.debug-toolbar')?.checkVisibility())`

/**
 * Clicks a rust-analyzer code lens and waits until it started a terminal (run) or a
 * debug session (debug). rust-analyzer re-renders its lenses while it finishes loading
 * the workspace, which can swallow a click, so the click is retried.
 */
export const clickCodeLens = async (context: TestContext, title: string, { debug = false }: { debug?: boolean } = {}): Promise<void> => {
  const started = debug ? isDebugging : isTerminalVisible
  for (let attempt = 1; ; attempt++) {
    await context.Editor.clickCodeLens(title)
    try {
      await waitFor(context, started, `code lens ${title} to start`, debug ? 60_000 : 20_000)
      return
    } catch (error) {
      if (attempt === 3) {
        throw error
      }
    }
  }
}

export const runInTerminal = async (context: TestContext, args: string[]): Promise<void> => {
  const command = await findCargo()
  await context.Terminal.show()
  await context.Terminal.execute(`${windows ? '& ' : ''}${[command, ...args].map(quote).join(' ')}`)
}

export const settings = (context: TestContext): Record<string, unknown> => ({
  'rust-analyzer.checkOnSave': true,
  'rust-analyzer.testExplorer': true,
  'rust-analyzer.restartServerOnConfigChange': false,
  'rust-analyzer.showRequestFailedErrorNotification': false,
  'rust-analyzer.inlayHints.typeHints.enable': true,
  'rust-analyzer.inlayHints.parameterHints.enable': true,
  'rust-analyzer.inlayHints.chainingHints.enable': false,
  'rust-analyzer.inlayHints.closingBraceHints.enable': false,
  'rust-analyzer.lens.enable': true,
  'rust-analyzer.debug.engine': 'vadimcn.vscode-lldb',
  'terminal.integrated.cwd': context.Workspace.getWorkspacePath(),
  'terminal.integrated.defaultProfile.windows': 'PowerShell',
  'terminal.integrated.env.linux': { PROMPT_COMMAND: null, PS1: '$ ' },
  'editor.quickSuggestions': { other: false, comments: false, strings: false },
  'editor.suggestOnTriggerCharacters': false,
  'editor.wordBasedSuggestions': 'off',
  'editor.inlineSuggest.enabled': false,
  'editor.autoClosingBrackets': 'never',
  'editor.inlayHints.enabled': 'on',
  'editor.formatOnSave': false,
  'files.autoSave': 'off',
  'lldb.suppressUpdateNotifications': true,
  'lldb.launch.terminal': 'console',
  'lldb.consoleMode': 'evaluate',
})

export const tasksJson = (): string =>
  JSON.stringify(
    {
      version: '2.0.0',
      tasks: [
        {
          type: 'cargo',
          command: 'build',
          problemMatcher: ['$rustc'],
          group: 'build',
          label: 'cargo build inventory',
        },
      ],
    },
    null,
    2,
  )

export const launchJson = (): string =>
  JSON.stringify(
    {
      version: '0.2.0',
      configurations: [
        {
          type: 'lldb',
          request: 'launch',
          name: 'Debug inventory',
          cargo: {
            args: ['build', '--bin=inventory', '--package=inventory'],
            filter: { name: 'inventory', kind: 'bin' },
          },
          args: [],
          cwd: '${workspaceFolder}',
          internalConsoleOptions: 'neverOpen',
        },
      ],
    },
    null,
    2,
  )

const statusExpression = `(() => {
  const item = document.querySelector('[id="rust-lang.rust-analyzer.status"], [id^="rust-lang.rust-analyzer"]')
  if (!item) return 'missing'
  const busy = item.querySelector('.codicon-loading, .codicon-sync~spin, .codicon-modifier-spin')
  return (busy ? 'busy:' : 'idle:') + (item.getAttribute('aria-label') || item.textContent || '')
})()`

/**
 * Waits until the rust-analyzer status bar item reports that the workspace is
 * loaded and indexing finished (no spinner).
 */
export const waitForReady = async ({ Workbench }: TestContext, timeout = 180_000): Promise<void> => {
  const deadline = Date.now() + timeout
  let status = ''
  let idleSince = 0
  while (Date.now() < deadline) {
    status = String(await Workbench.evaluate({ expression: statusExpression }))
    if (status.startsWith('idle:')) {
      idleSince ||= Date.now()
      if (Date.now() - idleSince > 1500) {
        return
      }
    } else {
      idleSince = 0
    }
    await delay(250)
  }
  throw new Error(`rust-analyzer did not become ready within ${timeout}ms, last status: ${status}`)
}

/**
 * Polls a renderer expression until it returns a truthy value and returns that value.
 */
export const waitFor = async ({ Workbench }: TestContext, expression: string, description: string, timeout = 60_000): Promise<any> => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await Workbench.evaluate({ expression })
    if (value) {
      return value
    }
    await delay(200)
  }
  throw new Error(`Timed out after ${timeout}ms waiting for ${description}`)
}

const suggestionLabels = `[...document.querySelectorAll('.suggest-widget.visible .monaco-list-row')].map((row) => row.getAttribute('aria-label') || '')`

/**
 * Opens the suggest widget. Typing can open it as well, so this triggers it without
 * requiring it to be hidden first (triggering an open widget is harmless).
 */
export const openSuggest = async (context: TestContext): Promise<void> => {
  await context.QuickPick.executeCommand('Trigger Suggest', { pressKeyOnce: true })
  await waitFor(context, `Boolean(document.querySelector('.suggest-widget.visible'))`, 'suggest widget')
}

/**
 * Waits for a visible completion item whose aria-label matches the pattern and returns that label.
 */
export const waitForSuggestion = async (context: TestContext, pattern: RegExp): Promise<string> => {
  try {
    return await waitFor(
      context,
      `${suggestionLabels}.find((label) => new RegExp(${JSON.stringify(pattern.source)}).test(label))`,
      `completion ${pattern}`,
      30_000,
    )
  } catch (error) {
    const labels = await context.Workbench.evaluate({ expression: `JSON.stringify(${suggestionLabels})` })
    throw new Error(`${String(error)}; visible completions: ${labels}`)
  }
}

const inlayHintTexts = `[...document.querySelectorAll('.editor-instance .view-line span[class*="dyn-rule"]')].map((span) => span.textContent.replaceAll('\\u00a0', ' ')).join('')`

export const waitForInlayHint = (context: TestContext, text: string): Promise<void> =>
  waitFor(context, `${inlayHintTexts}.includes(${JSON.stringify(text)})`, `inlay hint ${JSON.stringify(text)}`)

export const waitForNoInlayHints = (context: TestContext): Promise<void> =>
  waitFor(context, `${inlayHintTexts} === ''`, 'inlay hints to be hidden')

export const waitForActiveTab = (context: TestContext, name: string): Promise<void> =>
  waitFor(
    context,
    `document.querySelector('.part.editor .tab.active')?.getAttribute('data-resource-name') === ${JSON.stringify(name)}`,
    `active editor ${name}`,
  )

export const waitForEditorText = (context: TestContext, text: string): Promise<void> =>
  waitFor(
    context,
    `[...document.querySelectorAll('.part.editor .editor-instance .view-lines')].some((lines) => lines.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}))`,
    `editor text ${JSON.stringify(text)}`,
  )

export const revertAndClose = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await Editor.press('Escape')
  await QuickPick.executeCommand('View: Revert and Close Editor')
}

export const setup = async (context: TestContext, { debug = false }: { debug?: boolean } = {}): Promise<void> => {
  const { Editor, Extensions, Notification, Panel, RunningExtensions, Terminal, Workspace } = context
  await findCargo()
  await Editor.closeAllEditorGroups()
  await Terminal.killAll()
  const names = await listFixtureFiles(fixtures)
  await Workspace.setFiles([
    ...(await Promise.all(names.map(async (name) => ({ name, content: await readFile(join(fixtures, name), 'utf8') })))),
    { name: '.vscode/settings.json', content: JSON.stringify(settings(context), null, 2) },
    { name: '.vscode/tasks.json', content: tasksJson() },
    ...(debug ? [{ name: '.vscode/launch.json', content: launchJson() }] : []),
  ])
  // Warm the target directory so cargo check, runs, tests and debug builds are fast and offline.
  await cargo(context, ['build', '--all-targets', '--quiet'])
  // Requires --enable-extensions: with extensions disabled, installed extensions cannot be enabled.
  await Extensions.install({ id: 'rust-lang.rust-analyzer', name: 'rust-analyzer' })
  if (debug) {
    await Extensions.install({ id: 'vadimcn.vscode-lldb', name: 'CodeLLDB' })
  }
  await Editor.open('models.rs')
  await Editor.shouldHaveBreadCrumb('models.rs')
  await RunningExtensions.showAndWaitFor('rust-analyzer')
  await Editor.closeAll()
  await Editor.open('models.rs')
  await waitForReady(context)
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
  await Panel.hide()
}

export const stopDebugging = async ({ RunAndDebug, Workbench }: TestContext): Promise<void> => {
  const running = await Workbench.evaluate({ expression: 'Boolean(document.querySelector(".debug-toolbar")?.checkVisibility())' })
  if (running) await RunAndDebug.stop()
}

export const teardown = async (context: TestContext): Promise<void> => {
  const { Editor, Notification, Panel, Terminal } = context
  await stopDebugging(context)
  await Notification.closeAll({ force: true })
  await Terminal.killAll()
  await Editor.closeAll()
  await Panel.hide()
}
