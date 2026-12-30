import { expect, test } from '@jest/globals'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const fixturePath = fileURLToPath(new URL('./fixtures/container-size-gc.mjs', import.meta.url))

test.each(['Map', 'Set'])(
  '%s size counts entries of subclasses and does not keep measured containers alive',
  async (kind) => {
    const { stdout } = await execFileAsync(process.execPath, [fixturePath, kind], {
      env: { ...process.env, FORCE_COLOR: '1' },
      timeout: 25_000,
    })
    const { alive, growth } = JSON.parse(stdout)
    expect(alive).toBe(0)
    // Loading the worker changes a few collections of the measured process as well.
    expect(growth).toBeGreaterThanOrEqual(950)
    expect(growth).toBeLessThan(1050)
  },
  30_000,
)
