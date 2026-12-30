import { expect, test } from '@jest/globals'
import { fileURLToPath } from 'node:url'
import { runTestWithCallback } from '../src/parts/RunTestWithCallback/RunTestWithCallback.ts'
import * as TestStage from '../src/parts/TestStage/TestStage.ts'

const scenario = fileURLToPath(new URL('../../e2e/src/json-document-schema-churn.ts', import.meta.url))

test('JSON schema churn reports the two generated IDs only after successful cleanup', async () => {
  const events: string[] = []
  const noop = async () => {}
  const context = {
    Editor: {
      open: noop,
      setCursor: noop,
      hover: noop,
      shouldHaveText: noop,
      closeAll: async () => {
        events.push('closed')
      },
    },
    QuickPick: { executeCommand: noop },
    Problems: { show: noop, filter: noop, shouldHaveVisibleTextCount: noop, shouldHaveVisibleCount: noop, clearFilter: noop },
    Hover: { hide: noop },
    Panel: { hide: noop },
    Workspace: {
      add: noop,
      remove: async (name: string) => {
        events.push(name)
      },
    },
  }
  const run = () => runTestWithCallback(context, scenario, true, 2, 'linux')
  await expect(run()).resolves.toEqual(['churn-1.json', 'churn-1.schema.json'])
  expect(events).toEqual(['closed', 'churn-1.json', 'churn-1.schema.json'])
  context.Workspace.remove = async () => {
    throw new Error('removal failed')
  }
  await expect(run()).rejects.toThrow('removal failed')
})

test('ordinary scenario results are ignored and only string IDs cross the worker boundary', async () => {
  await expect(TestStage.run({ run: () => ({ value: () => {} }) }, {})).resolves.toBeUndefined()
  await expect(TestStage.run({ run: () => ({ retiredResources: [null, '', 'resource.json', {}] }) }, {})).resolves.toEqual([
    'resource.json',
  ])
})
