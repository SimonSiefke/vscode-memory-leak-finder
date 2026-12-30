import { expect, jest, test } from '@jest/globals'
import type { Session } from '../src/parts/Session/Session.ts'
import { getAccessibilityNodeCount } from '../src/parts/GetAccessibilityNodeCount/GetAccessibilityNodeCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureAccessibilityNodeCount/MeasureAccessibilityNodeCount.ts'

const createSession = (getNodes: () => unknown) => {
  const invoke = jest.fn(async (method: string, _options: unknown): Promise<any> => {
    switch (method) {
      case 'Accessibility.enable':
      case 'Accessibility.disable':
        return { result: {} }
      case 'Accessibility.getFullAXTree':
        return { result: { nodes: getNodes() } }
      default:
        throw new Error(method)
    }
  })
  return { session: { invoke } as unknown as Session, invoke }
}

test('counts all accessibility nodes, including ignored ones', async () => {
  const { session, invoke } = createSession(() => [
    { ignored: false, nodeId: '1' },
    { ignored: true, nodeId: '2' },
    { ignored: false, nodeId: '3' },
  ])
  expect(await getAccessibilityNodeCount(session)).toBe(3)
  expect(invoke.mock.calls).toEqual([['Accessibility.getFullAXTree', {}]])
})

test('reports zero for an empty tree', async () => {
  const { session } = createSession(() => [])
  expect(await getAccessibilityNodeCount(session)).toBe(0)
})

test('throws when the response has no nodes', async () => {
  const invoke = jest.fn(async (): Promise<any> => ({ result: { other: true } }))
  const session = { invoke } as unknown as Session
  await expect(getAccessibilityNodeCount(session)).rejects.toThrow()
})

test('enables the accessibility domain once, keeps it enabled until release, then disables it', async () => {
  let nodes: unknown[] = [{}, {}]
  const { session, invoke } = createSession(() => nodes)
  const [arg] = measure.create(session)
  expect(await measure.start(arg)).toBe(2)
  nodes = [{}, {}, {}, {}]
  expect(await measure.stop(arg)).toBe(4)
  await measure.releaseResources(arg)
  expect(invoke.mock.calls.map(([method]) => method)).toEqual([
    'Accessibility.enable',
    'Accessibility.getFullAXTree',
    'Accessibility.getFullAXTree',
    'Accessibility.disable',
  ])
})

test('resolves the public measure name and detects growth', () => {
  expect(getMeasure({ Measures: { measure } }, 'accessibility-node-count')).toBe(measure)
  expect(measure.id).toBe('accessibilityNodeCount')
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 2))).toBe(false)
})
