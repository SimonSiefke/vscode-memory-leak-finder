import * as ExpectLocatorSingleElementCondition from '../ExpectLocatorSingleElementCondition/ExpectLocatorSingleElementCondition.ts'

export const toHaveCss = (locator: any, key: string, value: any, options = {}) => {
  if (typeof value === 'string') {
    value = value.trim()
  }
  if (value instanceof RegExp) {
    // @ts-expect-error
    options.isRegex = true
    value = value.toString()
  }
  return ExpectLocatorSingleElementCondition.checkSingleElementCondition('toHaveCss', locator, { key, value, ...options })
}
