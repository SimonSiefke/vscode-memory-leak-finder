import * as MergeStacks from '../MergeStacks/MergeStacks.js'

/**
 * @param {string} input
 */
const splitMessageAndStack = (input) => {
  const lines = input.split('\n')
  if (lines.length === 1) {
    return {
      message: input,
      stack: '',
    }
  }
  if (lines[1].startsWith('    at ')) {
    return {
      message: lines[0],
      stack: lines.slice(1).join('\n'),
    }
  }
  return {
    message: input,
    stack: '',
  }
}

export class DevtoolsProtocolError extends Error {
  /**
   * @param {string} input
   * @param {string} [errorCode]
   */
  constructor(input, errorCode) {
    const { message, stack } = splitMessageAndStack(input)
    super(message)
    this.name = 'DevtoolsProtocolError'
    if (stack) {
      // V8 always sets the stack of a freshly constructed error
      /** @type {string} */
      this.stack = MergeStacks.mergeStacks(/** @type {string} */ (this.stack), stack)
    }
    if (errorCode) {
      this.code = errorCode
    }
  }
}
