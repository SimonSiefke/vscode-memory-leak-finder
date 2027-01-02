import { expect, test } from '@jest/globals'
import { getMonkeyPatchElectronUtilityProcessScript } from '../src/parts/MonkeyPatchElectronUtilityProcessScript/MonkeyPatchElectronUtilityProcessScript.ts'

const patch = () => {
  const calls: any[] = []
  const utilityProcess = {
    fork(...args: any[]) {
      calls.push(args)
      return 'child'
    },
  }
  const fn = new Function(`return ${getMonkeyPatchElectronUtilityProcessScript({ entryPath: '/mock/entry.mjs' })}`)()
  fn.call({ utilityProcess })
  return { calls, fork: utilityProcess.fork.bind(utilityProcess) }
}

test('starts utility processes with the mock entry and keeps the options', () => {
  const { calls, fork } = patch()
  const env = { A: '1' }
  expect(fork('/app/bootstrap-fork.js', ['--type=extensionHost'], { env, execArgv: ['--inspect=1'] })).toBe('child')
  expect(calls).toEqual([
    [
      '/mock/entry.mjs',
      ['--type=extensionHost'],
      { env: { A: '1', VMLF_ORIGINAL_ENTRY: '/app/bootstrap-fork.js' }, execArgv: ['--inspect=1'] },
    ],
  ])
  expect(env).toEqual({ A: '1' })
})

test('supports calls without arguments and without an environment', () => {
  const { calls, fork } = patch()
  fork('/app/a.js')
  fork('/app/b.js', { serviceName: 'b' })
  expect(calls).toEqual([
    ['/mock/entry.mjs', [], { env: { ...process.env, VMLF_ORIGINAL_ENTRY: '/app/a.js' } }],
    ['/mock/entry.mjs', [], { env: { ...process.env, VMLF_ORIGINAL_ENTRY: '/app/b.js' }, serviceName: 'b' }],
  ])
})
