import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { getMeasure } from '../../linux-specific-measures/src/parts/LinuxSpecificMeasures/LinuxSpecificMeasures.ts'
import { measures, scenarios } from '../src/scenarios.ts'

const cli = join(import.meta.dirname, '../src/main.ts')

test('lists all scenarios and resolves each memory measure', () => {
  const result = spawnSync(process.execPath, [cli, '--list'], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(scenarios.size, 100)
  assert.deepEqual(result.stdout.trim().split('\n'), [...scenarios.keys()])
  for (const id of measures.values()) if (id) assert.equal(typeof getMeasure(id).compare, 'function')
})

test('filters the catalog before launching workers', () => {
  const result = spawnSync(process.execPath, [cli, '--list', '--only', 'half-close$'], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(result.stdout.trim().split('\n'), ['tcp/half-close', 'unix/half-close'])
})

const linux = { skip: process.platform !== 'linux' }

test('repeats a workload in isolation and records descriptor counts', linux, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'kernel-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const result = spawnSync(
    process.execPath,
    [cli, '--only', '^file/exclusive-create$', '--warmup', '1', '--runs', '2', '--results-dir', dir],
    {
      env: { ...process.env, TMPDIR: dir },
      encoding: 'utf8',
    },
  )
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /memory not measured/)
  assert.deepEqual(await readdir(dir), ['file-exclusive-create.json'])
  const report = JSON.parse(await readFile(join(dir, 'file-exclusive-create.json'), 'utf8'))
  assert.equal(report.runs, 2)
  assert.deepEqual(report.growth, [])
  assert.deepEqual(report.beforeFiles, report.afterFiles)
})

test('a missing measure prerequisite fails the suite without reporting clean samples', linux, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'kernel-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const result = spawnSync(
    process.execPath,
    [cli, '--only', '^file/exclusive-create$,^file/append$', '--measure', 'linux-cgroup-memory', '--results-dir', dir],
    {
      env: { ...process.env, LINUX_CGROUP_PATH: '' },
      encoding: 'utf8',
    },
  )
  assert.equal(result.status, 1)
  assert.match(result.stderr, /LINUX_CGROUP_PATH/)
  assert.match(result.stdout, /0 completed, 1 failed, 1 not run/)
  assert.deepEqual(await readdir(dir), ['file-exclusive-create.json'])
})

test('rejects invalid counts, unknown measures and leak checks without a measure', linux, () => {
  for (const args of [['--warmup=-1'], ['--runs', '0'], ['--measure', 'missing'], ['--check-leaks']]) {
    const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Invalid|Unknown measure|requires a memory measure/)
  }
})
