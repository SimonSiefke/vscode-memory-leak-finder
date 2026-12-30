import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import { install } from '../src/parts/MeasureIndexeddbConnectionGrowth/Tracker.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureIndexeddbConnectionGrowth
test('resolves indexeddb-connection-growth through the public registry', () => {
  expect(getMeasure({ Measures }, 'indexeddb-connection-growth')).toBe(measure)
})

test('only successful opens count, and both normal and forced close remove connections', () => {
  class Database extends EventTarget {
    close() {}
  }
  class Request extends EventTarget {
    result = new Database()
  }
  class Factory {
    open() {
      return new Request()
    }
  }
  const open = Factory.prototype.open
  const tracker = install({ IDBFactory: Factory, IDBDatabase: Database, AbortController })
  const factory = new Factory()
  const first = factory.open()
  const second = factory.open()
  const before = tracker.snapshot()
  expect(before.openConnections).toBe(0)
  first.dispatchEvent(new Event('success'))
  second.dispatchEvent(new Event('success'))
  expect(tracker.snapshot().openConnections).toBe(2)
  first.result.close()
  second.result.dispatchEvent(new Event('close'))
  expect(measure.isLeak(measure.compare(before, tracker.snapshot()))).toBe(false)
  tracker.dispose()
  expect(Factory.prototype.open).toBe(open)
})
