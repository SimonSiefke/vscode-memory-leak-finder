const CHAR_0 = 48
const CHAR_CLOSING_BRACKET = 93
const CHAR_COMMA = 44
const CHAR_MINUS = 45
const CHAR_NEWLINE = 10
const CHAR_SPACE = 32
const CHAR_TAB = 9

/**
 * Parses comma-separated numbers from a Uint8Array buffer into a number array
 * @param {Uint8Array} data - The buffer containing comma-separated numbers
 * @param {any} array - The array to store parsed numbers
 * @param {number} arrayIndex - The starting index in the array
 * @param {number} currentNumber - The current number being parsed (from previous chunk)
 * @param {boolean} hasDigits - Whether we have digits in the current number (from previous chunk)
 * @returns {{dataIndex: number, arrayIndex: number, done: boolean, currentNumber: number, hasDigits: boolean}} - The new data index, array index, completion status, and parsing state
 * @throws {RangeError} When array index is out of bounds
 */
export const parseHeapSnapshotArray = (data: Uint8Array, array: Uint32Array, arrayIndex: number, currentNumber = 0, hasDigits = false) => {
  const dataLength = data.length
  let i = 0
  let numberStart = 0
  // The numbers are stored as uint32, so 32-bit integer math gives the same result as floating point math, but is faster
  let current = currentNumber | 0

  // Numbers before the last comma are complete, so parsing their digits needs no check for the end of the data
  const lastComma = data.lastIndexOf(CHAR_COMMA)

  while (i < dataLength) {
    if (!hasDigits) {
      // Fast path for numbers that are followed by a comma
      while (i < lastComma) {
        let digit = data[i] ^ CHAR_0
        if (digit >= 10) {
          break
        }
        let value = digit
        i++
        while ((digit = data[i] ^ CHAR_0) < 10) {
          value = (Math.imul(value, 10) + digit) | 0
          i++
        }
        array[arrayIndex++] = value
        if (data[i] === CHAR_COMMA) {
          i++
        }
      }
      if (i === dataLength) {
        break
      }
    }
    const code = data[i]
    // The xor maps '0'-'9' to 0-9 and every other byte to 10 or more
    let digit = code ^ CHAR_0
    if (digit < 10) {
      if (!hasDigits) {
        numberStart = i
        hasDigits = true
      }
      do {
        current = (Math.imul(current, 10) + digit) | 0
        i++
      } while (i < dataLength && (digit = data[i] ^ CHAR_0) < 10)
      continue
    }
    if (hasDigits && code !== CHAR_MINUS) {
      array[arrayIndex++] = current
      current = 0
      hasDigits = false
    }
    i++
    if (code === CHAR_COMMA) {
      continue
    }
    if (code === CHAR_CLOSING_BRACKET) {
      return {
        arrayIndex,
        currentNumber: 0,
        dataIndex: i,
        done: true,
        hasDigits: false,
      }
    }
    if (code !== CHAR_NEWLINE && code !== CHAR_SPACE && code !== CHAR_TAB && code !== CHAR_MINUS) {
      throw new Error(`unexpected token ${code}`)
    }
  }

  return {
    arrayIndex,
    currentNumber: current >>> 0,
    // If a number might continue in the next chunk, point to its first digit in this chunk
    dataIndex: hasDigits ? numberStart : dataLength,
    done: false, // Not done because we haven't seen a closing bracket
    hasDigits,
  }
}
