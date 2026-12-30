import { HeapSnapshotParserError } from '../HeapSnapshotParserError/HeapSnapshotParserError.ts'

const CHAR_BACKSLASH = 92
const CHAR_CLOSING_BRACKET = 93
const CHAR_COMMA = 44
const CHAR_OPENING_BRACKET = 91
const CHAR_QUOTE = 34
const CHAR_SPACE = 32
const DEFAULT_CHUNK_SIZE = 1024 * 1024

export type OnStringsChunk = (chunk: Uint8Array<ArrayBuffer>) => void

export interface StringsEncoder {
  /** Processes a part of the strings section. Returns true when the end of the section was reached. */
  readonly write: (data: Uint8Array) => boolean
}

/**
 * Splits the strings section into chunks that are complete JSON arrays, so that they can be parsed with JSON.parse,
 * which is much faster than parsing strings with custom code. Only about one chunk is kept in memory at a time.
 *
 * Only \" and \\ are meant to be unescaped, other escape sequences like \n are kept as they are.
 * To get this result from JSON.parse, the backslash of these other escape sequences is escaped.
 */
export const createStringsEncoder = (onChunk: OnStringsChunk, chunkSize = DEFAULT_CHUNK_SIZE): StringsEncoder => {
  let output = new Uint8Array(0)
  let offset = 0
  let stringStart = 0
  let insideString = false
  let afterBackslash = false

  const flush = (): void => {
    // An incomplete string at the end is moved to the next chunk
    const end = insideString ? stringStart : offset
    if (end > 1) {
      const rest = output.slice(end, offset)
      // The byte before an incomplete string is the comma, which can be replaced
      const last = insideString ? end - 1 : end
      output[last] = CHAR_CLOSING_BRACKET
      onChunk(output.subarray(0, last + 1))
      output = new Uint8Array(0)
      offset = 0
      if (insideString) {
        reserve(rest.length)
        output.set(rest, offset)
        stringStart = offset
        offset += rest.length
      }
    }
  }

  const reserve = (size: number): void => {
    // One additional byte for the closing bracket
    const required = offset + size + 1
    if (required > output.length) {
      const newOutput = new Uint8Array(Math.max(required, output.length * 2, chunkSize + size + 1))
      newOutput.set(output.subarray(0, offset))
      output = newOutput
    }
    if (offset === 0) {
      output[offset++] = CHAR_OPENING_BRACKET
    }
  }

  return {
    write(data) {
      // At most every byte is escaped or is a quote that needs a comma, and the opening bracket might be added
      reserve(data.length * 2 + 1)
      // Accessing local variables is much faster than accessing the variables of the outer function
      const out = output
      const { length } = data
      let o = offset
      let i = 0
      let done = false
      while (i < length) {
        if (insideString) {
          if (afterBackslash) {
            const code = data[i++]
            if (code !== CHAR_QUOTE && code !== CHAR_BACKSLASH) {
              out[o++] = CHAR_BACKSLASH
            }
            out[o++] = code
            afterBackslash = false
          }
          let code = 0
          while (i < length && (code = data[i++]) !== CHAR_QUOTE && code !== CHAR_BACKSLASH) {
            out[o++] = code
          }
          if (code === CHAR_QUOTE) {
            out[o++] = code
            insideString = false
          } else if (code === CHAR_BACKSLASH) {
            out[o++] = code
            afterBackslash = true
          }
          continue
        }
        const code = data[i++]
        if (code === CHAR_QUOTE) {
          if (o > 1) {
            out[o++] = CHAR_COMMA
          }
          insideString = true
          stringStart = o
          out[o++] = code
        } else if (code === CHAR_CLOSING_BRACKET) {
          done = true
          break
        } else if (code !== CHAR_COMMA && code > CHAR_SPACE) {
          throw new HeapSnapshotParserError(`unexpected token ${code} in strings`)
        }
      }
      offset = o
      if (done || offset >= chunkSize) {
        flush()
      }
      return done
    },
  }
}
