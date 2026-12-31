import * as Ide from '../Ide/Ide.ts'

interface BaseCliFlag {
  /** Shown by `--help`. */
  readonly description: string
}

export type CliFlag = BaseCliFlag &
  (
    | { readonly type: 'boolean' }
    | { readonly type: 'string'; readonly optional?: boolean; readonly placeholder?: string; readonly values?: readonly string[] }
    | { readonly type: 'integer'; readonly max?: number; readonly min: number; readonly optional?: boolean }
  )

export type CliFlags = Readonly<Record<string, CliFlag>>

export interface CliFlagGroup {
  readonly flags: CliFlags
  readonly title: string
}

const boolean = (description: string): CliFlag => ({ description, type: 'boolean' })
const string = (placeholder: string, description: string): CliFlag => ({ description, placeholder, type: 'string' })
const port = (description: string): CliFlag => ({ description, max: 65_535, min: 0, type: 'integer' })

/** The order of groups and flags is the order in the `--help` output. */
export const cliFlagGroups: readonly CliFlagGroup[] = [
  {
    flags: {
      '--cwd': string('path', 'Folder that contains the scenarios in src (default: packages/e2e)'),
      '--only': string('pattern', 'Run only the scenarios whose file name matches'),
      '--continue': string('name', 'Skip the scenarios that sort before this file name'),
      '--shard': string('index/count', 'Run one part of the scenarios, for example 1/4'),
      '--run-skipped-tests-anyway': boolean('Also run scenarios that are marked as skipped'),
      '--run-network-tests-anyway': boolean('Also run scenarios that need network access'),
      '--watch': boolean('Stay open and select scenarios interactively'),
      '--workers': {
        description: 'Accepted for compatibility, scenarios always run one after another',
        min: 1,
        optional: true,
        type: 'integer',
      },
    },
    title: 'Scenarios',
  },
  {
    flags: {
      '--measure': string('name', 'What to measure (default: event-listener-count). Implies --check-leaks'),
      '--check-leaks': boolean('Measure each scenario and report leaks'),
      '--runs': { description: 'How often to repeat the scenario while measuring (default: 1)', min: 1, type: 'integer' },
      '--require-growth-per-run': boolean('Only report leaks that grow by at least the number of --runs'),
      '--measure-after': boolean('Warm up with a few runs before measuring'),
      '--timeout-between': { description: 'Milliseconds to wait after the runs, before the final measurement', min: 0, type: 'integer' },
      '--restart-between': boolean('Restart the application before each scenario'),
      '--startup-runs': {
        description: 'How often to launch the application for from-start measures (default: 1)',
        min: 1,
        type: 'integer',
      },
      '--bisect': boolean('Search for the version that introduced a leak. Requires --check-leaks'),
      '--track-functions': boolean('Instrument the application code to track function calls'),
      '--resolve-extension-source-maps': boolean('Map locations in extensions to their original source'),
      '--process-root-strategy': {
        description: 'Which process tree to measure (default: launch-pid)',
        type: 'string',
        values: ['launch-pid', 'ssh-remote-server'],
      },
    },
    title: 'Measuring',
  },
  {
    flags: {
      '--measure-node': boolean('Measure the main process instead of the renderer process'),
      '--measure-node-subprocess': boolean('Measure the subprocess that the scenario starts'),
      '--subprocess-runtime': {
        description: 'Runtime of the measured subprocess (default: node)',
        type: 'string',
        values: ['node', 'bun'],
      },
      '--inspect-extensions': boolean('Measure the extension host'),
      '--inspect-extensions-port': port('Debugging port of the extension host (default: 5870)'),
      '--inspect-shared-process': boolean('Measure the shared process'),
      '--inspect-shared-process-port': port('Debugging port of the shared process (default: 5879)'),
      '--inspect-ptyhost': boolean('Measure the pty host'),
      '--inspect-ptyhost-port': port('Debugging port of the pty host (default: 5877)'),
      '--inspect-process': string('name', 'Measure a Node.js child process, for example htmlServerMain'),
      '--inspect-integrated-browser': boolean('Measure the page in the integrated browser'),
    },
    title: 'Process to measure',
  },
  {
    flags: {
      '--ide': { description: 'Application to test (default: vscode)', type: 'string', values: [Ide.VsCode, Ide.Cursor] },
      '--vscode-version': string('version', 'VS Code version to download, or insiders:<commit>'),
      '--vscode-path': string('path', 'Use this VS Code executable instead of downloading one'),
      '--insiders-commit': string('hash', 'Download the insiders build of this commit'),
      '--commit': string('ref', 'Build VS Code from this commit'),
      '--build-vscode-minified': boolean('Create a minified build when building from a commit'),
      '--use-stable-vscode-repo-path': boolean('Build in the same folder for every commit'),
      '--disable-vscode-node-modules-cache': boolean('Do not cache node_modules when building from a commit'),
      '--platform': string('name', 'Platform of the VS Code build to download (default: the current one)'),
      '--update-url': string('url', 'Server to download VS Code from'),
      '--launch-agent-window': boolean('Open the agents window instead of the editor window'),
      '--enable-extensions': boolean('Run with extensions enabled'),
      '--clear-extensions': boolean('Remove installed extensions before starting'),
      '--headless': boolean('Do not show the application window'),
      '--open-devtools': boolean('Open the developer tools'),
      '--setup-only': boolean('Prepare VS Code without running scenarios. Requires --commit'),
      '--login': boolean('Open VS Code to sign in, and keep the profile for later runs'),
    },
    title: 'Application',
  },
  {
    flags: {
      '--enable-proxy': boolean('Record network requests with a proxy'),
      '--use-proxy-mock': boolean('Answer network requests with recorded responses'),
      '--convert-requests-to-mocks': boolean('Turn recorded requests into mocks and exit'),
      '--create-all-mock-data-zip': boolean('Create a zip file with all mock data and exit'),
      '--enable-websocket-compression': boolean('Compress the connection to the application'),
      '--download-user-data-zip-file-url': string('url', 'Download the user data folder from this url'),
      '--download-user-data-zip-file-token': string('token', 'Access token for the user data download'),
      '--allow-copilot-auth-in-ci': boolean('Allow scenarios that need a Copilot login to run in CI'),
    },
    title: 'Network and login',
  },
  {
    flags: {
      '--record-video': boolean('Record a video of the scenarios'),
      '--compress-video': boolean('Compress the recorded video'),
      '--screencast-quality': { description: 'Quality of the recorded frames (default: 95)', max: 100, min: 0, type: 'integer' },
      '--color': { description: 'Use colors in the output (default: true)', optional: true, type: 'string', values: ['true', 'false'] },
      '--show-skipped-failed-test-duration': boolean('Also print the duration of skipped and failed scenarios'),
      '--verbose': boolean('Print more details with --compute-vscode-node-modules-cache-key'),
      '--help': boolean('Print this help and exit. Also -h'),
    },
    title: 'Output',
  },
  {
    flags: {
      '--run-mode': { description: 'How scenario files are loaded (default: auto)', type: 'string', values: ['auto', 'vm', 'import'] },
      '--disable-timeouts': boolean('Do not limit how long a step can take, for debugging'),
      '--page-object-path': string('path', 'Use this page object implementation'),
      '--compute-vscode-node-modules-cache-key': boolean('Print the node_modules cache key of --commit and exit'),
      '--resolve-vscode-commit-hash': boolean('Print the full hash of --commit and exit'),
    },
    title: 'Advanced',
  },
]

export const cliFlags: CliFlags = Object.assign({}, ...cliFlagGroups.map((group) => group.flags))

const duplicateCodeOnlyFlags: CliFlags = {
  '--source-file': string('path', 'JavaScript file to scan, can be repeated'),
  '--source-type': { description: 'How to parse the files', type: 'string', values: ['module', 'script'] },
  '--duplicate-code-output': string('path', 'Where to write the result'),
  '--no-source-maps': boolean('Do not map locations to the original source'),
}

export const duplicateCodeFlagGroup: CliFlagGroup = {
  flags: duplicateCodeOnlyFlags,
  title: 'Only with --measure duplicate-code',
}

/** `--measure duplicate-code` scans files without launching VS Code and has its own options. */
export const duplicateCodeFlags: CliFlags = {
  ...cliFlags,
  ...duplicateCodeOnlyFlags,
}

/** The `compare-snapshots` command doesn't launch VS Code and only takes these options. */
export const compareSnapshotsFlags: CliFlags = {
  '--min-growth': { description: 'Only show counts that grew by at least this number (default: 1)', min: 1, type: 'integer' },
  '--script-map': string('path', 'JSON file with script urls, to show source locations'),
  '--output': string('path', 'Write all results to this JSON file'),
}

export const compareSnapshotsFlagGroup: CliFlagGroup = {
  flags: compareSnapshotsFlags,
  title: 'Only with compare-snapshots',
}
