import { NodeForkedProcessRpcParent } from '@lvce-editor/rpc'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { CliArgumentError } from '../CliArgumentError/CliArgumentError.ts'
import * as CliFlags from '../CliFlags/CliFlags.ts'
import { formatSnapshotComparison, type GrowingFunction } from '../FormatSnapshotComparison/FormatSnapshotComparison.ts'
import { normalizeArgv } from '../NormalizeArgv/NormalizeArgv.ts'
import { root } from '../Root/Root.ts'

export const commandName = 'compare-snapshots'

export interface CompareSnapshotsOptions {
  readonly after: string
  readonly before: string
  readonly minGrowth: number
  readonly output: string
  readonly scriptMap: string
}

export const parseOptions = (argv: readonly string[]): CompareSnapshotsOptions => {
  const firstOption = argv.findIndex((argument) => argument.startsWith('-'))
  const paths = firstOption === -1 ? argv : argv.slice(0, firstOption)
  const options = firstOption === -1 ? [] : normalizeArgv(argv.slice(firstOption), CliFlags.compareSnapshotsFlags)
  if (paths.length !== 2) {
    throw new CliArgumentError(`${commandName} needs two files: ${commandName} <before.heapsnapshot> <after.heapsnapshot> [options]`)
  }
  const getValue = (name: string): string => {
    const index = options.lastIndexOf(name)
    return index === -1 ? '' : options[index + 1]
  }
  const getPath = (name: string): string => {
    const value = getValue(name)
    return value && resolve(value)
  }
  const [before, after] = paths.map((path) => resolve(path))
  const output = getPath('--output')
  if (output === before || output === after) {
    throw new CliArgumentError('--output must not overwrite a heap snapshot')
  }
  return { after, before, minGrowth: Number(getValue('--min-growth') || 1), output, scriptMap: getPath('--script-map') }
}

const checkFile = async (path: string): Promise<void> => {
  const stats = await stat(path).catch(() => undefined)
  if (!stats?.isFile()) {
    throw new CliArgumentError(`File not found: ${path}`)
  }
}

const readScriptMap = async (path: string): Promise<unknown> => {
  // The worker would otherwise use the script maps of the last measurement, which belong to other snapshots.
  if (!path) {
    return {}
  }
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    throw new CliArgumentError(`Cannot read the script map ${path}: ${error instanceof Error ? error.message : error}`)
  }
}

export const compareSnapshots = async (argv: readonly string[]): Promise<void> => {
  const { after, before, minGrowth, output, scriptMap } = parseOptions(argv)
  await Promise.all([checkFile(before), checkFile(after)])
  const options = { minCount: minGrowth, scriptLocations: true, scriptMap: await readScriptMap(scriptMap) }
  const rpc = await NodeForkedProcessRpcParent.create({
    commandMap: {},
    execArgv: ['--max-old-space-size=8192'],
    path: join(root, 'packages', 'heap-snapshot-worker', 'src', 'main.ts'),
    stdio: 'inherit',
  })
  let rows: readonly GrowingFunction[]
  try {
    rows = await rpc.invoke('HeapSnapshot.compareFunctions2', before, after, options)
  } finally {
    await rpc.dispose()
  }
  const sorted = rows.toSorted((a, b) => b.delta - a.delta)
  if (output) {
    await mkdir(dirname(output), { recursive: true })
    await writeFile(output, JSON.stringify(sorted, null, 2) + '\n')
  }
  process.stdout.write(formatSnapshotComparison(sorted, minGrowth))
}
