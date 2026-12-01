import type { Session } from '../Session/Session.ts'
import type { Dynamic } from '../Types/Types.ts'
import * as DevtoolsEventType from '../DevtoolsEventType/DevtoolsEventType.ts'
import { DevtoolsProtocolLayerTree, DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

export interface CompositorLayerState {
  enabled: boolean
  eventCount: number
  lastCount: number | undefined
  listener: ((message: Dynamic) => void) | undefined
  readonly waiters: Set<() => void>
}

export interface CompositorLayerTimeouts {
  /** Maximum time to wait for the first `layerTreeDidChange` after `LayerTree.enable`. */
  readonly firstEventMs: number
  /** Stop waiting once no further `layerTreeDidChange` arrives within this window. */
  readonly settleMs: number
}

export const defaultTimeouts: CompositorLayerTimeouts = {
  firstEventMs: 3000,
  settleMs: 250,
}

export const createState = (): CompositorLayerState => {
  return {
    enabled: false,
    eventCount: 0,
    lastCount: undefined,
    listener: undefined,
    waiters: new Set(),
  }
}

/**
 * Counts layers that draw content. Only those layers get backing stores
 * (tiles / textures) in the compositor, so they are the ones that cost GPU
 * memory. Structural layers without content (clips, scroll containers) and
 * layers marked invisible are ignored.
 */
export const countCompositorLayers = (layers: unknown): number => {
  if (!Array.isArray(layers)) {
    return 0
  }
  let count = 0
  for (const layer of layers) {
    if (layer && layer.drawsContent === true && layer.invisible !== true) {
      count++
    }
  }
  return count
}

const notifyWaiters = (state: CompositorLayerState): void => {
  const waiters = [...state.waiters]
  state.waiters.clear()
  for (const waiter of waiters) {
    waiter()
  }
}

const addListener = (session: Session, state: CompositorLayerState): void => {
  if (state.listener) {
    return
  }
  if (typeof session.on !== 'function') {
    throw new Error(`Compositor layer count requires a session with event listener support`)
  }
  const listener = (message: Dynamic): void => {
    state.lastCount = countCompositorLayers(message?.params?.layers)
    state.eventCount++
    notifyWaiters(state)
  }
  state.listener = listener
  session.on(DevtoolsEventType.LayerTreeLayerTreeDidChange, listener)
}

const removeListener = (session: Dynamic, state: CompositorLayerState): void => {
  const { listener } = state
  if (!listener) {
    return
  }
  state.listener = undefined
  const event = DevtoolsEventType.LayerTreeLayerTreeDidChange
  if (typeof session.off === 'function') {
    session.off(event, listener)
  }
  if (session.listeners?.[event] === listener) {
    delete session.listeners[event]
  }
}

/**
 * Resolves true when a new layerTreeDidChange event arrived after
 * `eventCount`, or false after `timeoutMs`.
 */
const waitForEventAfter = async (state: CompositorLayerState, eventCount: number, timeoutMs: number): Promise<boolean> => {
  if (state.eventCount > eventCount) {
    return true
  }
  if (timeoutMs <= 0) {
    return false
  }
  const { promise, resolve } = Promise.withResolvers<void>()
  const waiter = (): void => resolve()
  state.waiters.add(waiter)
  const timer = setTimeout(waiter, timeoutMs)
  try {
    await promise
  } finally {
    clearTimeout(timer)
    state.waiters.delete(waiter)
  }
  return state.eventCount > eventCount
}

// Chromium sends `layerTreeDidChange` from a main-frame lifecycle update, not
// reliably from `LayerTree.enable` itself. An idle page produces no frames, so
// schedule one. The callback is a no-op and its frame is not awaited: a hidden
// page never runs it, and the bounded wait below handles that case.
const requestFrameExpression = 'void requestAnimationFrame(() => {})'

const requestFrame = async (session: Session): Promise<void> => {
  try {
    await DevtoolsProtocolRuntime.evaluate(session, {
      expression: requestFrameExpression,
      returnByValue: true,
    })
  } catch {
    // Without a frame the reading falls back to the last seen value.
  }
}

/**
 * Takes one reading. The domain is enabled only while a reading is taken and
 * disabled again afterwards, because Chromium builds the whole layer tree for
 * every frame while it is enabled. After enabling, one frame is requested and
 * the latest `layerTreeDidChange` within a short settle window wins. When no
 * event arrives (headless or software compositing setups may never send one),
 * the last seen value or 0 is reported instead of hanging.
 */
export const getCompositorLayerCount = async (
  session: Session,
  state: CompositorLayerState,
  timeouts: CompositorLayerTimeouts = defaultTimeouts,
): Promise<number> => {
  addListener(session, state)
  try {
    const eventCountBefore = state.eventCount
    await DevtoolsProtocolLayerTree.enable(session)
    state.enabled = true
    const deadline = Date.now() + timeouts.firstEventMs
    await requestFrame(session)
    if (await waitForEventAfter(state, eventCountBefore, deadline - Date.now())) {
      while (true) {
        const seen = state.eventCount
        const remaining = Math.min(timeouts.settleMs, deadline - Date.now())
        if (!(await waitForEventAfter(state, seen, remaining))) {
          break
        }
      }
    }
    return state.lastCount ?? 0
  } finally {
    removeListener(session, state)
    if (state.enabled) {
      state.enabled = false
      await DevtoolsProtocolLayerTree.disable(session)
    }
  }
}

export const releaseResources = async (session: Session, state: CompositorLayerState): Promise<void> => {
  removeListener(session, state)
  notifyWaiters(state)
  if (!state.enabled) {
    return
  }
  state.enabled = false
  try {
    await DevtoolsProtocolLayerTree.disable(session)
  } catch {
    // The page may already be gone; there is nothing left to disable.
  }
}
