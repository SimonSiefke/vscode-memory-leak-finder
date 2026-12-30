import { expect, jest, test } from '@jest/globals'
import * as Vm from 'node:vm'
import * as Electron from '../src/parts/Electron/Electron.ts'

class TestError extends Error {
  constructor(error: unknown, message: string) {
    super(`${message}: ${error}`)
  }
}

const createElectronPageObject = (evaluate: (expression: string) => Promise<unknown>) => {
  const waitForIdle = jest.fn(async () => {})
  const electron = Electron.create({
    electronApp: {
      evaluate,
    },
    expect: {},
    ideVersion: {
      major: 1,
      minor: 0,
      patch: 0,
    },
    page: {
      waitForIdle,
    },
    platform: 'linux',
    VError: TestError,
  })
  return { electron, waitForIdle }
}

test('setWindowWidth preserves the other window bounds', async () => {
  const evaluate = jest.fn(async (_expression: string) => 1000)
  const { electron, waitForIdle } = createElectronPageObject(evaluate)

  await electron.setWindowWidth(1000)

  expect(evaluate).toHaveBeenCalledTimes(1)
  expect(evaluate.mock.calls[0][0]).toContain('...bounds,\n    width: 1000')
  expect(waitForIdle).toHaveBeenCalledTimes(1)
})

const createFakeElectronContext = (initialWidth: number) => {
  const widths: number[] = []
  let bounds = { height: 800, width: initialWidth, x: 0, y: 0 }
  const window = {
    getBounds: () => bounds,
    id: 42,
    isDestroyed: () => false,
    isVisible: () => true,
    setBounds: (newBounds: typeof bounds) => {
      bounds = newBounds
      widths.push(newBounds.width)
    },
  }
  // Omit setTimeout so the test catches any dependence on Electron’s main-process timers.
  const context = Vm.createContext({
    _____electron: {
      BrowserWindow: {
        fromId: (id: number) => (id === window.id ? window : null),
        getAllWindows: () => [window],
        getFocusedWindow: () => window,
      },
    },
  })
  const evaluate = jest.fn(async (expression: string) => Vm.runInContext(expression, context))
  return { evaluate, widths }
}

test('resizeWindowWidth resizes by one pixel by default', async () => {
  const { evaluate, widths } = createFakeElectronContext(605)
  const { electron, waitForIdle } = createElectronPageObject(evaluate)

  await electron.resizeWindowWidth({
    stepDelay: 0,
    width: 600,
  })

  expect(widths).toEqual([604, 603, 602, 601, 600])
  expect(waitForIdle).toHaveBeenCalledTimes(1)
})

test('resizeWindowWidth resizes by the requested step size and ends at the target width', async () => {
  const { evaluate, widths } = createFakeElectronContext(1000)
  const { electron } = createElectronPageObject(evaluate)

  await electron.resizeWindowWidth({
    stepDelay: 0,
    stepSize: 150,
    width: 600,
  })

  expect(widths).toEqual([850, 700, 600])
})

test('resizeWindowWidth grows the window', async () => {
  const { evaluate, widths } = createFakeElectronContext(600)
  const { electron } = createElectronPageObject(evaluate)

  await electron.resizeWindowWidth({
    stepDelay: 0,
    stepSize: 10,
    width: 625,
  })

  expect(widths).toEqual([610, 620, 625])
})

test('resizeWindowWidth does nothing when the window already has the target width', async () => {
  const { evaluate, widths } = createFakeElectronContext(600)
  const { electron } = createElectronPageObject(evaluate)

  await electron.resizeWindowWidth({
    stepDelay: 0,
    stepSize: 10,
    width: 600,
  })

  expect(widths).toEqual([])
})

test('resizeWindowWidth rejects invalid step sizes', async () => {
  const evaluate = jest.fn(async (_expression: string) => undefined)
  const { electron } = createElectronPageObject(evaluate)

  await expect(electron.resizeWindowWidth({ stepSize: 0, width: 600 })).rejects.toThrow(
    'Failed to resize window to width 600: TypeError: Window resize step size must be a positive integer',
  )
  expect(evaluate).not.toHaveBeenCalled()
})

test('resizeWindowWidth rejects invalid widths', async () => {
  const evaluate = jest.fn(async (_expression: string) => undefined)
  const { electron } = createElectronPageObject(evaluate)

  await expect(electron.resizeWindowWidth({ width: 0 })).rejects.toThrow(
    'Failed to resize window to width 0: TypeError: Window width must be a positive integer',
  )
  expect(evaluate).not.toHaveBeenCalled()
})

test('resizeWindowWidth times out when Electron stops replying', async () => {
  jest.useFakeTimers()
  try {
    const { evaluate, widths } = createFakeElectronContext(605)
    const { promise, resolve } = Promise.withResolvers<void>()
    const { electron } = createElectronPageObject(evaluate)
    const result = electron.resizeWindowWidth({ stepDelay: 1, width: 600 })
    const assertion = expect(result).rejects.toThrow('Window resize did not finish within 10000ms')
    // Let the first step finish, then stall the second setBounds call.
    await jest.advanceTimersByTimeAsync(0)
    evaluate.mockReturnValueOnce(promise)
    await jest.advanceTimersByTimeAsync(10_000)
    await assertion
    resolve()
    await jest.runAllTimersAsync()
    expect(widths).toEqual([604])
  } finally {
    jest.useRealTimers()
  }
})
