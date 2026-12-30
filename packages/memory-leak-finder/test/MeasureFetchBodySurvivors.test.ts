import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureFetchBodySurvivors
test('resolves fetch-body-survivors through the public registry', () => {
  expect(getMeasure({ Measures }, 'fetch-body-survivors')).toBe(measure)
})

test('counts unread, locked and cloned bodies without disturbing them', async () => {
  const response = new Response('example')
  const clone = response.clone()
  const reader = clone.body!.getReader()
  const consumed = new Response('done')
  await consumed.text()
  const cancelled = new Response('cancelled')
  await cancelled.body!.cancel()
  expect(measure.sample.call([response, clone, consumed, cancelled, new Response(null)])).toEqual({ unread: 2, locked: 1 })
  expect(response.bodyUsed).toBe(false)
  expect(response.body?.locked).toBe(false)
  reader.releaseLock()
  expect(await clone.text()).toBe('example')
})
