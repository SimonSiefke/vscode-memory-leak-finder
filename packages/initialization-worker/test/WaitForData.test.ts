import { afterEach, expect, jest, test } from '@jest/globals'
import { EventEmitter } from 'node:events'
import { waitForData } from '../src/parts/WaitForData/WaitForData.ts'

afterEach(() => {
  jest.useRealTimers()
})

test('silent debugger output times out after five minutes and removes listeners', async () => {
  jest.useFakeTimers()
  const stream = new EventEmitter()
  const result = waitForData(stream, 'Debugger listening on', () => {})
  const rejected = expect(result).rejects.toThrow('Timed out after 300000ms waiting for Debugger listening on')
  await jest.advanceTimersByTimeAsync(300000)
  await rejected
  expect(stream.eventNames()).toEqual([])
  expect(jest.getTimerCount()).toBe(0)
})

test('slow startup succeeds and clears the deadline', async () => {
  jest.useFakeTimers()
  const stream = new EventEmitter()
  const result = waitForData(stream, 'Debugger listening on', () => {})
  await jest.advanceTimersByTimeAsync(299000)
  stream.emit('data', 'Debugger listening on ws://localhost')
  await expect(result).resolves.toBe('Debugger listening on ws://localhost')
  expect(stream.eventNames()).toEqual([])
  expect(jest.getTimerCount()).toBe(0)
})

test.each(['end', 'close'])('rejects when output emits %s', async (event) => {
  const stream = new EventEmitter()
  const result = waitForData(stream, 'Debugger listening on', () => {})
  stream.emit(event)
  await expect(result).rejects.toThrow('Output closed while waiting for Debugger listening on')
  expect(stream.eventNames()).toEqual([])
})

test('ignored output does not reset the deadline', async () => {
  jest.useFakeTimers()
  const stream = new EventEmitter()
  const result = waitForData(stream, 'DevTools listening on', () => {})
  const rejected = expect(result).rejects.toThrow('Timed out')
  await jest.advanceTimersByTimeAsync(200000)
  stream.emit('data', 'ignored warning')
  await jest.advanceTimersByTimeAsync(100000)
  await rejected
  expect(stream.eventNames()).toEqual([])
})

test('partial startup error shares the output deadline and cleans up its listener', async () => {
  jest.useFakeTimers()
  const { waitForDevtoolsListening } = await import('../src/parts/WaitForDevtoolsListening/WaitForDevtoolsListening.ts')
  const stream = new EventEmitter()
  const result = waitForDevtoolsListening(stream)
  const rejected = expect(result).rejects.toThrow('Timed out after 300000ms waiting for DevTools listening on')
  stream.emit('data', 'App threw an error during load')
  await jest.advanceTimersByTimeAsync(300000)
  await rejected
  expect(stream.eventNames()).toEqual([])
  expect(jest.getTimerCount()).toBe(0)
})

test('buffered stderr keeps the DevTools endpoint while an ignored warning is checked', async () => {
  jest.useFakeTimers()
  const { PassThrough } = await import('node:stream')
  const { waitForDevtoolsListening } = await import('../src/parts/WaitForDevtoolsListening/WaitForDevtoolsListening.ts')
  const stream = new PassThrough({ objectMode: true })
  stream.write('Debugger attached.')
  stream.write('DevTools listening on ws://localhost:9222/devtools/browser/test\n')
  const result = waitForDevtoolsListening(stream)
  const settled = result.then(
    (value) => value,
    (error: Error) => error.message,
  )
  await jest.advanceTimersByTimeAsync(300000)
  expect(await settled).toBe('ws://localhost:9222/devtools/browser/test')
  expect(stream.listenerCount('data')).toBe(0)
  expect(jest.getTimerCount()).toBe(0)
  stream.destroy()
})

test('buffered stderr survives the handoff from the debugger reader to the DevTools reader', async () => {
  jest.useFakeTimers()
  const { PassThrough } = await import('node:stream')
  const { waitForDebuggerListening } = await import('../src/parts/WaitForDebuggerListening/WaitForDebuggerListening.ts')
  const { waitForDevtoolsListening } = await import('../src/parts/WaitForDevtoolsListening/WaitForDevtoolsListening.ts')
  const stream = new PassThrough({ objectMode: true })
  stream.write('Debugger listening on ws://localhost:1234\n')
  stream.write('DevTools listening on ws://localhost:9222/devtools/browser/test\n')
  expect(await waitForDebuggerListening(stream)).toBe('ws://localhost:1234')
  const settled = waitForDevtoolsListening(stream).catch((error: Error) => error.message)
  await jest.advanceTimersByTimeAsync(300000)
  expect(await settled).toBe('ws://localhost:9222/devtools/browser/test')
  expect(stream.listenerCount('data')).toBe(0)
  stream.destroy()
})

test('buffered startup errors still read the following stack after pausing stderr', async () => {
  const { PassThrough } = await import('node:stream')
  const { waitForDevtoolsListening } = await import('../src/parts/WaitForDevtoolsListening/WaitForDevtoolsListening.ts')
  const stream = new PassThrough({ objectMode: true })
  stream.write('App threw an error during load\n')
  stream.write('ReferenceError: startup failed\n    at main.js:1:1\n')
  await expect(waitForDevtoolsListening(stream)).rejects.toThrow('App threw an error during load: ReferenceError: startup failed')
  expect(stream.listenerCount('data')).toBe(0)
  stream.destroy()
})

test('timeout error includes the recent output for diagnosis', async () => {
  jest.useFakeTimers()
  const stream = new EventEmitter()
  const result = waitForData(stream, 'DevTools listening on', () => {})
  const settled = result.catch((error: Error) => error.message)
  stream.emit('data', 'Debugger attached.\n')
  await jest.advanceTimersByTimeAsync(300000)
  expect(await settled).toBe('Timed out after 300000ms waiting for DevTools listening on. Recent output:\nDebugger attached.')
})

test('already ended output rejects immediately instead of waiting for the deadline', async () => {
  jest.useFakeTimers()
  const { PassThrough } = await import('node:stream')
  const stream = new PassThrough({ objectMode: true })
  stream.end()
  stream.resume()
  await jest.advanceTimersByTimeAsync(0)
  expect(stream.readableEnded).toBe(true)
  await expect(waitForData(stream, 'DevTools listening on', () => {})).rejects.toThrow(
    'Output closed while waiting for DevTools listening on',
  )
  expect(jest.getTimerCount()).toBe(0)
  stream.destroy()
})
