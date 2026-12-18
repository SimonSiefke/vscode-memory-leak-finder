import * as UnwrapDevtoolsEvaluateResult from '../src/parts/UnwrapDevtoolsEvaluateResult/UnwrapDevtoolsEvaluateResult.js'
import * as ErrorCodes from '../src/parts/ErrorCodes/ErrorCodes.js'
import { test, expect } from '@jest/globals'

/** @typedef {import('../src/parts/DevtoolsRpc/DevtoolsRpc.js').DevtoolsRawResult} DevtoolsRawResult */

test('unwrapResult - undefined', () => {
  expect(
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      result: {
        result: {
          type: 'undefined',
        },
      },
    }),
  ).toBeUndefined()
})

test('unwrapResult - number', () => {
  expect(
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      result: {
        result: {
          type: 'number',
          value: 1,
        },
      },
    }),
  ).toBe(1)
})

test('unwrapResult - string', () => {
  expect(
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      result: {
        result: {
          type: 'number',
          value: 'test',
        },
      },
    }),
  ).toBe('test')
})

test('unwrapResult - object', () => {
  expect(
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      result: {
        result: {
          type: 'object',
          value: {},
        },
      },
    }),
  ).toEqual({})
})

test('unwrapResult - unknown value', () => {
  expect(() =>
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      id: 1,
    }),
  ).toThrow(new Error(`Failed to unwrap devtools evaluate result`))
})

test('unwrapResult - result with empty object', () => {
  expect(
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      id: 2,
      result: {},
    }),
  ).toEqual({})
})

test('unwrapResult - performance metrics', () => {
  expect(
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      result: {
        metrics: [
          {
            name: 'LayoutCount',
            value: 2,
          },
        ],
      },
    }),
  ).toEqual({
    metrics: [
      {
        name: 'LayoutCount',
        value: 2,
      },
    ],
  })
})

test('unwrapResult - wrapped null', () => {
  expect(UnwrapDevtoolsEvaluateResult.unwrapResult({ result: { result: { type: 'object', subtype: 'null', value: null } } })).toBe(null)
})

test('unwrapResult - result and internalProperties', () => {
  expect(
    UnwrapDevtoolsEvaluateResult.unwrapResult(
      /** @type {DevtoolsRawResult} */ (
        /** @type {unknown} */ ({
          result: {
            result: [],
            internalProperties: [],
          },
        })
      ),
    ),
  ).toEqual({
    result: [],
    internalProperties: [],
  })
})

test('unwrapResult - dom counters', () => {
  const rawResult = {
    id: 9,
    result: { documents: 4, nodes: 1065, jsEventListeners: 1907 },
    sessionId: 'EC3785F8DB8BF6BAD8FAA4D8539CC71D',
  }
  expect(UnwrapDevtoolsEvaluateResult.unwrapResult(rawResult)).toEqual({
    documents: 4,
    nodes: 1065,
    jsEventListeners: 1907,
  })
})

test('unwrapResult - heap usage', () => {
  const rawResult = {
    id: 9,
    result: { usedSize: 58546384, totalSize: 72617984 },
    sessionId: '1E8CFE6179C022F428E3CCF6C2E0E7D4',
  }
  expect(UnwrapDevtoolsEvaluateResult.unwrapResult(rawResult)).toEqual({
    usedSize: 58546384,
    totalSize: 72617984,
  })
})

test('unwrapResult - heap snapshot object id', () => {
  const rawResult = {
    id: 9,
    result: { heapSnapshotObjectId: '123' },
    sessionId: '1E8CFE6179C022F428E3CCF6C2E0E7D4',
  }
  expect(UnwrapDevtoolsEvaluateResult.unwrapResult(rawResult)).toEqual({
    heapSnapshotObjectId: '123',
  })
})

test('unwrapResult - global lexical scope names', () => {
  const rawResult = {
    id: 9,
    result: { names: [] },
    sessionId: '1E8CFE6179C022F428E3CCF6C2E0E7D4',
  }
  expect(UnwrapDevtoolsEvaluateResult.unwrapResult(rawResult)).toEqual({
    names: [],
  })
})

test('unwrapResult - preserves method not found errors', () => {
  expect.assertions(2)
  try {
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      error: {
        code: -32601,
        message: "'Memory.startSampling' wasn't found",
      },
    })
  } catch (error) {
    expect(error).toMatchObject({
      code: ErrorCodes.E_DEVTOOLS_METHOD_NOT_FOUND,
      message: "'Memory.startSampling' wasn't found",
    })
    expect(error).toBeInstanceOf(Error)
  }
})

test('unwrapResult - does not classify unrelated protocol failures as method not found', () => {
  expect.assertions(2)
  try {
    UnwrapDevtoolsEvaluateResult.unwrapResult({
      error: {
        code: -32602,
        message: 'Invalid parameters',
      },
    })
  } catch (error) {
    expect(error).toMatchObject({
      message: 'Invalid parameters',
    })
    expect(error).not.toHaveProperty('code')
  }
})
