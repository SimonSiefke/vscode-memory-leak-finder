import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { release, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { selectScenarios } from '../../node-e2e/src/selectScenarios.ts'
import { measures, scenarios } from './scenarios.ts'

// The cgroup measure flags total charged memory, which includes the Node.js heap and file cache.
const cgroupDetails = (stats: readonly { name: string; delta: number | null }[]) =>
  stats
    .filter(({ name }) => name === 'kernel' || name === 'slab_unreclaimable')
    .map(({ name, delta }) => `, ${name} ${delta === null ? 'unavailable' : `${delta} bytes`}`)
    .join('')

const main = async () => {
  const { values } = parseArgs({
    options: {
      help: { type: 'boolean' },
      list: { type: 'boolean' },
      only: { type: 'string' },
      measure: { type: 'string', default: 'none' },
      warmup: { type: 'string', default: '2' },
      runs: { type: 'string', default: '5' },
      settle: { type: 'string', default: '100' },
      timeout: { type: 'string', default: '120000' },
      'results-dir': { type: 'string' },
      'check-leaks': { type: 'boolean' },
    },
  })
  if (values.help)
    return console.log(`Usage: npm run e2e:linux-kernel -- [options]
  --list                         List selected workloads
  --only <patterns>              Comma-separated names or regular expressions
  --measure <name>               ${[...measures.keys()].join(', ')} (default: none)
  --warmup <n> --runs <n>       Warmup and measured cycles (default: 2 and 5)
  --settle <ms>                 Delay before each sample (default: 100)
  --timeout <ms>                Per-scenario timeout (default: 120000)
  --results-dir <path>          Output directory for JSON results
  --check-leaks                 Fail on growth reported by the selected measure`)
  const names = selectScenarios([...scenarios.keys()], values.only)
  if (values.list) return console.log(names.join('\n'))
  if (process.platform !== 'linux') throw new Error('Linux is required')
  const { measure, warmup, runs, settle, timeout } = values
  if (!measures.has(measure)) throw new Error(`Unknown measure ${measure}`)
  if (measure === 'none' && values['check-leaks']) throw new Error('--check-leaks requires a memory measure')
  for (const [key, value] of Object.entries({ warmup, runs, settle, timeout })) {
    if (!/^\d+$/.test(value) || Number(value) > 2147483647 || (!Number(value) && key !== 'settle'))
      throw new Error(`Invalid --${key} ${value}`)
  }
  const output = resolve(
    values['results-dir'] ?? join(import.meta.dirname, '../../../.vscode-memory-leak-finder-results/linux-kernel', measure),
  )
  await mkdir(output, { recursive: true })
  const options = { measure, kernel: release(), node: process.version, warmup: Number(warmup), runs: Number(runs), settle: Number(settle) }
  console.log(`${names.length} Linux scenarios, ${warmup} warmup + ${runs} runs, memory measure: ${measure}`)
  let failed = 0
  let flagged = 0
  let completed = 0
  for (const name of names) {
    const cwd = await mkdtemp(join(tmpdir(), 'kernel-e2e-'))
    const path = join(output, name.replace('/', '-') + '.json')
    try {
      const child = spawnSync(process.execPath, [join(import.meta.dirname, 'worker.ts'), name, measure, warmup, runs, settle], {
        cwd,
        encoding: 'utf8',
        timeout: Number(timeout),
        killSignal: 'SIGKILL',
        maxBuffer: 64 * 1024 * 1024,
      })
      if (child.error || child.status !== 0) {
        const error = child.error?.message || child.stderr.trim() || `Exited with ${child.status ?? child.signal}`
        await writeFile(path, JSON.stringify({ name, ...options, error }, null, 2) + '\n')
        console.error(`FAIL ${name}  ${error}`)
        failed++
        if (child.status === 2) break
        continue
      }
      const report = JSON.parse(child.stdout)
      await writeFile(path, JSON.stringify({ name, ...options, ...report }, null, 2) + '\n')
      if (report.flagged) flagged++
      if (report.growth.length) {
        failed++
        console.error(`FAIL ${name}  open descriptor growth: ${JSON.stringify(report.growth)}`)
      } else {
        completed++
        const detail = measure === 'linux-cgroup-memory' ? cgroupDetails(report.result.stats) : ''
        const summary = report.summary ? `  ${report.summary}${detail}` : ''
        console.log(`${report.flagged ? 'GROWS' : 'OK'} ${name}${summary}`)
      }
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  }
  const measurement = measure === 'none' ? 'memory not measured' : `${flagged} flagged by memory measure`
  console.log(`${completed} completed, ${failed} failed, ${names.length - completed - failed} not run, ${measurement}`)
  if (failed || (flagged && values['check-leaks'])) process.exitCode = 1
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
