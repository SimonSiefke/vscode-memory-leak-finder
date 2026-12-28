import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { getMeasure } from '../../linux-specific-measures/src/parts/LinuxSpecificMeasures/LinuxSpecificMeasures.ts'
import { countOpenFiles } from '../../node-e2e/src/openFiles.ts'
import { compareOpenFiles } from '../../node-e2e/src/compareOpenFiles.ts'
import { measures, scenarios } from './scenarios.ts'

const [name, measureName, warmup, runs, settle] = process.argv.slice(2)
const run = scenarios.get(name)
const id = measures.get(measureName)
if (!run || id === undefined) throw new Error('Unknown workload or measure')

await mkdir('work')
process.chdir('work')
await mkdir('tree/sub', { recursive: true })
await writeFile('input', 'one\ntwo\n')
await writeFile('tree/file', 'a')
await writeFile('tree/sub/item', 'nested')

const cycles = async (count: number) => {
  for (let i = 0; i < count; i++) await run!()
  await delay(Number(settle))
  return countOpenFiles()
}

const beforeFiles = await cycles(Number(warmup))
const measure = id ? getMeasure(id) : undefined
let measuring = false
try {
  measuring = true
  const args = measure?.create({ pid: process.pid }) ?? []
  try {
    const before = await measure?.start(...args)
    measuring = false
    const afterFiles = await cycles(Number(runs))
    measuring = true
    const after = await measure?.stop(...args)
    const result = await measure?.compare(before, after)
    const growth = compareOpenFiles(beforeFiles, afterFiles, 1)
    process.stdout.write(
      JSON.stringify({
        beforeFiles,
        afterFiles,
        growth,
        result,
        flagged: measure?.isLeak?.(result) ?? false,
        summary: measure?.summary?.(result),
      }),
    )
  } finally {
    await measure?.releaseResources?.(...args)
  }
} catch (error) {
  if (!measuring) throw error
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 2
}
