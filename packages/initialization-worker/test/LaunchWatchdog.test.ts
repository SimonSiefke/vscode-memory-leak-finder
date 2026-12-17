import { expect, jest, test } from '@jest/globals'
import { createLaunchWatchdog } from '../src/parts/LaunchWatchdog/LaunchWatchdog.ts'

test('createLaunchWatchdog - logs the current phase periodically until disposed', () => {
  jest.useFakeTimers()
  let time = 0
  const messages: string[] = []
  const watchdog = createLaunchWatchdog({ intervalMs: 1000, log: (message) => messages.push(message), now: () => time, pid: 42 })
  watchdog.setPhase('waiting for "DevTools listening on"')
  time = 2000
  jest.advanceTimersByTime(1000)
  expect(messages).toEqual(['[LaunchWatchdog] launch of PID 42 is still waiting for "DevTools listening on" after 2s (2s since launch)'])
  watchdog.setPhase('resuming the main process')
  time = 3000
  jest.advanceTimersByTime(1000)
  expect(messages[1]).toBe('[LaunchWatchdog] launch of PID 42 is still resuming the main process after 1s (3s since launch)')
  expect(watchdog.getPhase()).toBe('resuming the main process')
  watchdog.dispose()
  jest.advanceTimersByTime(5000)
  expect(messages).toHaveLength(2)
  jest.useRealTimers()
})
