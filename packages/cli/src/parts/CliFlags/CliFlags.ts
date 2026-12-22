import * as Ide from '../Ide/Ide.ts'

export type CliFlag =
  | { readonly type: 'boolean' }
  | { readonly type: 'string'; readonly optional?: boolean; readonly values?: readonly string[] }
  | { readonly type: 'integer'; readonly max?: number; readonly min: number; readonly optional?: boolean }

export type CliFlags = Readonly<Record<string, CliFlag>>

const boolean: CliFlag = { type: 'boolean' }
const string: CliFlag = { type: 'string' }
const port: CliFlag = { max: 65_535, min: 0, type: 'integer' }

export const cliFlags: CliFlags = {
  '--allow-copilot-auth-in-ci': boolean,
  '--bisect': boolean,
  '--build-vscode-minified': boolean,
  '--check-leaks': boolean,
  '--clear-extensions': boolean,
  '--color': { optional: true, type: 'string', values: ['true', 'false'] },
  '--commit': string,
  '--compress-video': boolean,
  '--compute-vscode-node-modules-cache-key': boolean,
  '--continue': string,
  '--convert-requests-to-mocks': boolean,
  '--create-all-mock-data-zip': boolean,
  '--cwd': string,
  '--disable-timeouts': boolean,
  '--disable-vscode-node-modules-cache': boolean,
  '--download-user-data-zip-file-token': string,
  '--download-user-data-zip-file-url': string,
  '--enable-extensions': boolean,
  '--enable-proxy': boolean,
  '--enable-websocket-compression': boolean,
  '--headless': boolean,
  '--ide': { type: 'string', values: [Ide.VsCode, Ide.Cursor] },
  '--insiders-commit': string,
  '--inspect-extensions': boolean,
  '--inspect-extensions-port': port,
  '--inspect-integrated-browser': boolean,
  '--inspect-process': string,
  '--inspect-ptyhost': boolean,
  '--inspect-ptyhost-port': port,
  '--inspect-shared-process': boolean,
  '--inspect-shared-process-port': port,
  '--launch-agent-window': boolean,
  '--login': boolean,
  '--measure': string,
  '--measure-after': boolean,
  '--measure-node': boolean,
  '--only': string,
  '--open-devtools': boolean,
  '--page-object-path': string,
  '--platform': string,
  '--process-root-strategy': { type: 'string', values: ['launch-pid', 'ssh-remote-server'] },
  '--record-video': boolean,
  '--resolve-extension-source-maps': boolean,
  '--resolve-vscode-commit-hash': boolean,
  '--restart-between': boolean,
  '--run-mode': { type: 'string', values: ['auto', 'vm', 'import'] },
  '--run-network-tests-anyway': boolean,
  '--run-skipped-tests-anyway': boolean,
  '--runs': { min: 1, type: 'integer' },
  '--screencast-quality': { max: 100, min: 0, type: 'integer' },
  '--setup-only': boolean,
  '--shard': string,
  '--show-skipped-failed-test-duration': boolean,
  '--startup-runs': { min: 1, type: 'integer' },
  '--timeout-between': { min: 0, type: 'integer' },
  '--track-functions': boolean,
  '--update-url': string,
  '--use-proxy-mock': boolean,
  '--use-stable-vscode-repo-path': boolean,
  '--verbose': boolean,
  '--vscode-path': string,
  '--vscode-version': string,
  '--watch': boolean,
  // The count is accepted for compatibility, tests always run in one worker.
  '--workers': { min: 1, optional: true, type: 'integer' },
}

/** `--measure duplicate-code` scans files without launching VS Code and has its own options. */
export const duplicateCodeFlags: CliFlags = {
  ...cliFlags,
  '--duplicate-code-output': string,
  '--no-source-maps': boolean,
  '--source-file': string,
  '--source-type': { type: 'string', values: ['module', 'script'] },
}
