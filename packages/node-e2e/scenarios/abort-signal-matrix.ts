import { noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

const longLivedSignal = new AbortController().signal

// The listener of a combined signal refers to the controller of one of its sources, and nothing else uses them.
export const scenarios: Record<string, Scenario> = {
  'any-listener-uses-controller': {
    run() {
      const controller = new AbortController()
      const signal = AbortSignal.any([controller.signal])
      signal.addEventListener('abort', () => controller.abort())
    },
  },
  'any-onabort-uses-controller': {
    run() {
      const controller = new AbortController()
      AbortSignal.any([controller.signal]).onabort = () => controller.abort()
    },
  },
  'any-nested-listener-uses-controller': {
    run() {
      const controller = new AbortController()
      const signal = AbortSignal.any([AbortSignal.any([controller.signal]), new AbortController().signal])
      signal.addEventListener('abort', () => controller.abort())
    },
  },
  'any-listener': {
    run() {
      AbortSignal.any([new AbortController().signal]).addEventListener('abort', noop)
    },
  },
  'any-listener-removed-long-lived-source': {
    run() {
      const signal = AbortSignal.any([new AbortController().signal, longLivedSignal])
      signal.addEventListener('abort', noop)
      signal.removeEventListener('abort', noop)
    },
  },
  'any-aborted-long-lived-source': {
    run() {
      const controller = new AbortController()
      AbortSignal.any([controller.signal, longLivedSignal]).addEventListener('abort', noop)
      controller.abort()
    },
  },
}
