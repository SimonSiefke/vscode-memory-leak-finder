const CHAR_BACKSLASH = 92
const CHAR_CLOSING_BRACKET = 93
const CHAR_COMMA = 44
const CHAR_OPENING_BRACKET = 91
const CHAR_QUOTE = 34

/**
 * Converts a part of the strings section to a JSON array, which can be parsed much faster by JSON.parse than by custom code.
 *
 * The heap snapshot parser only unescapes \" and \\ and keeps other escape sequences like \n as they are.
 * To get the same result from JSON.parse, the backslash of these other escape sequences is escaped.
 */
export const encodeStringsChunk = (data: Uint8Array): Uint8Array<ArrayBuffer> => {
  // At most every byte is escaped. The unused part of the buffer is never written to, so it takes up no physical memory
  const result = new Uint8Array(data.length * 2 + 2)
  let offset = 0
  result[offset++] = CHAR_OPENING_BRACKET
  for (let i = 0; i < data.length; i++) {
    const code = data[i]
    result[offset++] = code
    if (code === CHAR_BACKSLASH) {
      const next = data[++i]
      if (next !== CHAR_QUOTE && next !== CHAR_BACKSLASH) {
        result[offset++] = CHAR_BACKSLASH
      }
      result[offset++] = next
    }
  }
  // Chunks are split after a separator, which would be a trailing comma in JSON
  let last = offset - 1
  while (last > 0 && result[last] <= 32) {
    last--
  }
  if (result[last] === CHAR_COMMA) {
    offset = last
  }
  result[offset++] = CHAR_CLOSING_BRACKET
  return result.subarray(0, offset)
}
