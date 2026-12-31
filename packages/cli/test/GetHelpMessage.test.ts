import { expect, test } from '@jest/globals'
import * as CliFlags from '../src/parts/CliFlags/CliFlags.ts'
import { getHelpMessage } from '../src/parts/GetHelpMessage/GetHelpMessage.ts'

test.each(Object.entries({ ...CliFlags.duplicateCodeFlags, ...CliFlags.compareSnapshotsFlags }))('describes %s', (name, flag) => {
  const lines = getHelpMessage().split('\n')
  const index = lines.findIndex((line) => line.trimStart().split(' ')[0] === name && line.startsWith('  -'))
  expect(index).not.toBe(-1)
  // Long options have their description on the next line.
  expect(`${lines[index]}\n${lines[index + 1]}`).toContain(flag.description)
})

test('shows which values an option takes', () => {
  const message = getHelpMessage()
  expect(message).toContain('--runs <n>')
  expect(message).toContain('--ide <vscode|cursor>')
  expect(message).toContain('--color [true|false]')
  expect(message).toContain('--only <pattern>')
})

test('fits into a terminal', () => {
  const longest = Math.max(
    ...getHelpMessage()
      .split('\n')
      .map((line) => line.length),
  )
  expect(longest).toBeLessThanOrEqual(120)
})
