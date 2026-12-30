import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import type { Session } from '../src/parts/Session/Session.ts'
import {
  countCompositorLayers,
  createState,
  getCompositorLayerCount,
  releaseResources,
} from '../src/parts/GetCompositorLayerCount/GetCompositorLayerCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureCompositorLayerCount/MeasureCompositorLayerCount.ts'

const event = 'LayerTree.layerTreeDidChange'

const fastTimeouts = { firstEventMs: 50, settleMs: 10 }

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

const readLayerCount = async (session: Session, state = createState()): Promise<number> => {
  const [count] = await Promise.all([getCompositorLayerCount(session, state, fastTimeouts), jest.runAllTimersAsync()])
  return count
}

const layer = (drawsContent: boolean, invisible?: boolean) => ({ drawsContent, invisible, layerId: String(Math.random()) })

type Emit = (layers: unknown) => void

const createSession = (onFrame: (emit: Emit) => void = () => {}, onEnable: (emit: Emit) => void = () => {}) => {
  const listeners: Record<string, any> = Object.create(null)
  const emit = (layers: unknown): void => {
    listeners[event]?.({ method: event, params: { layers } })
  }
  const invoke = jest.fn(async (method: string, _params?: unknown): Promise<any> => {
    if (method === 'LayerTree.enable') {
      onEnable(emit)
    }
    if (method === 'Runtime.evaluate') {
      setTimeout(() => onFrame(emit), 1)
      return { result: { result: { type: 'undefined' } } }
    }
    return { result: {} }
  })
  const session = {
    invoke,
    listeners,
    off(name: string, listener: unknown) {
      if (listeners[name] === listener) delete listeners[name]
    },
    on(name: string, listener: unknown) {
      listeners[name] = listener
    },
  }
  return { emit, invoke, listeners, session: session as unknown as Session }
}

test('countCompositorLayers counts visible layers that draw content', () => {
  expect(countCompositorLayers([layer(true), layer(false), layer(true, true), layer(true, false), null])).toBe(2)
  expect(countCompositorLayers(undefined)).toBe(0)
})

test('requests a frame after enable and reads the latest layerTreeDidChange', async () => {
  const { invoke, session } = createSession((emit) => {
    emit([layer(true)])
    setTimeout(() => emit([layer(true), layer(true), layer(true), layer(false)]), 1)
  })
  expect(await readLayerCount(session)).toBe(3)
  expect(invoke.mock.calls.map(([method]) => method)).toEqual(['LayerTree.enable', 'Runtime.evaluate', 'LayerTree.disable'])
  expect(invoke.mock.calls[1]?.[1]).toMatchObject({ expression: expect.stringContaining('requestAnimationFrame') })
})

test('counts an event that arrives before the frame request', async () => {
  const { session } = createSession(undefined, (emit) => emit([layer(true), layer(true)]))
  expect(await readLayerCount(session)).toBe(2)
})

test('enables the domain only while a reading is taken', async () => {
  let layers = [layer(true)]
  const { invoke, listeners, session } = createSession((emit) => emit(layers))
  const state = createState()
  expect(await readLayerCount(session, state)).toBe(1)
  expect(listeners[event]).toBeUndefined()
  expect(state.enabled).toBe(false)
  layers = [layer(true), layer(true)]
  expect(await readLayerCount(session, state)).toBe(2)
  expect(invoke.mock.calls.map(([method]) => method)).toEqual([
    'LayerTree.enable',
    'Runtime.evaluate',
    'LayerTree.disable',
    'LayerTree.enable',
    'Runtime.evaluate',
    'LayerTree.disable',
  ])
})

test('falls back to 0 and then to the last seen value when no event arrives', async () => {
  let emitOnFrame = false
  const { session } = createSession((emit) => {
    if (emitOnFrame) emit([layer(true), layer(true)])
  })
  const state = createState()
  expect(await readLayerCount(session, state)).toBe(0)
  emitOnFrame = true
  expect(await readLayerCount(session, state)).toBe(2)
  emitOnFrame = false
  expect(await readLayerCount(session, state)).toBe(2)
})

test('a failing frame request still falls back instead of throwing', async () => {
  const { invoke, session } = createSession()
  invoke.mockImplementation(async (method: string): Promise<any> => {
    if (method === 'Runtime.evaluate') throw new Error('Execution context was destroyed')
    return { result: {} }
  })
  expect(await readLayerCount(session)).toBe(0)
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('LayerTree.disable')
})

test('releaseResources wakes a pending reading, removes the listener and disables the domain', async () => {
  const { invoke, listeners, session } = createSession()
  const state = createState()
  const reading = getCompositorLayerCount(session, state, { firstEventMs: 60_000, settleMs: 10 })
  await jest.advanceTimersByTimeAsync(5)
  expect(listeners[event]).toBeDefined()
  await releaseResources(session, state)
  expect(listeners[event]).toBeUndefined()
  expect(await reading).toBe(0)
  expect(invoke.mock.calls.filter(([method]) => method === 'LayerTree.disable')).toHaveLength(1)
  await releaseResources(session, state)
  expect(invoke.mock.calls.filter(([method]) => method === 'LayerTree.disable')).toHaveLength(1)
})

test('releaseResources tolerates a closed session', async () => {
  const { invoke, session } = createSession()
  const state = createState()
  const reading = getCompositorLayerCount(session, state, { firstEventMs: 60_000, settleMs: 10 })
  await jest.advanceTimersByTimeAsync(5)
  invoke.mockRejectedValue(new Error('DevTools connection closed'))
  await expect(releaseResources(session, state)).resolves.toBeUndefined()
  expect(await reading).toBe(0)
})

test('resolves the public measure name and reports growth as a leak', () => {
  expect(getMeasure({ Measures: { measure } }, 'compositor-layer-count')).toBe(measure)
  const { session } = createSession()
  const [createdSession, state] = measure.create(session)
  expect(createdSession).toBe(session)
  expect(state.enabled).toBe(false)
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 2))).toBe(false)
})
