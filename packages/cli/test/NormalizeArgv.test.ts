import { readFile } from 'node:fs/promises'
import { expect, test } from '@jest/globals'
import * as CliFlags from '../src/parts/CliFlags/CliFlags.ts'
import { normalizeArgv } from '../src/parts/NormalizeArgv/NormalizeArgv.ts'

const normalize = (...argv: readonly string[]) => normalizeArgv(argv, CliFlags.cliFlags)

test('keeps valid arguments', () => {
  const argv = ['--only', '^base.ts', '--runs', '3', '--check-leaks', '--commit', '']
  expect(normalize(...argv)).toEqual(argv)
})

test('splits only at the first equals sign', () => {
  expect(normalize('--update-url=https://example.com/?a=b')).toEqual(['--update-url', 'https://example.com/?a=b'])
})

test.each([
  [['--check-leak'], 'Unknown option --check-leak. Did you mean --check-leaks?'],
  [['--run=3'], 'Unknown option --run. Did you mean --runs?'],
  [['-only', 'base'], 'Unknown option -only. Did you mean --only?'],
  [['--something-else-entirely'], 'Unknown option --something-else-entirely.'],
  [['--constructor'], 'Unknown option --constructor.'],
  [['editor-open'], 'Unexpected argument editor-open.'],
  [['--headless', 'true'], 'Unexpected argument true.'],
  [['--headless=false'], '--headless does not take a value'],
  [['--only'], '--only requires a value'],
  [['--only', '--check-leaks'], '--only requires a value'],
  [['--runs', 'abc'], '--runs must be an integer of at least 1, but got "abc"'],
  [['--runs', '3x'], '--runs must be an integer of at least 1, but got "3x"'],
  [['--runs', '0'], '--runs must be an integer of at least 1, but got "0"'],
  [['--runs='], '--runs must be an integer of at least 1, but got ""'],
  [['--inspect-ptyhost-port', '70000'], '--inspect-ptyhost-port must be an integer between 0 and 65535, but got "70000"'],
  [['--ide', 'curser'], '--ide must be one of vscode, cursor, but got "curser"'],
  [['--color', 'no'], '--color must be one of true, false, but got "no"'],
])('rejects %j', (argv, message) => {
  expect(() => normalize(...argv)).toThrow(new Error(message))
})

test('duplicate-code options are only known to that measure', () => {
  expect(() => normalize('--source-file', 'a.js')).toThrow('Unknown option --source-file.')
  expect(normalizeArgv(['--source-file', 'a.js', '--source-file', 'b.js'], CliFlags.duplicateCodeFlags)).toHaveLength(4)
})

test.each(['ci', 'pr', 'release', 'windows-handles'])('the %s workflow only passes known options', async (name) => {
  const workflow = await readFile(new URL(`../../../.github/workflows/${name}.yml`, import.meta.url), 'utf8')
  const commands = workflow.replaceAll('\\\n', ' ').matchAll(/(?:packages\/cli\/bin\/test\.js|args:) +(--[^|\n]*)/g)
  let count = 0
  for (const [, command] of commands) {
    const argv = command
      .replaceAll(/\$\{\{ matrix\.measure\.args \}\}/g, '')
      .replaceAll(/\$\{\{ matrix\.shard \}\}/g, '1')
      .trim()
      .split(/\s+/)
    expect(() => normalize(...argv)).not.toThrow()
    count++
  }
  expect(count).toBeGreaterThan(0)
})
