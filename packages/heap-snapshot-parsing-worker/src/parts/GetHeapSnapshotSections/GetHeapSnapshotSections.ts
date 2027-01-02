import type { ByteRange } from '../ByteRange/ByteRange.ts'
import { EMPTY_DATA, parseHeapSnapshotMetaData } from '../ParseHeapSnapshotMetaData/ParseHeapSnapshotMetaData.ts'
import * as TokenType from '../TokenType/TokenType.ts'

const CHAR_CLOSING_BRACKET = 93
const CHAR_CLOSING_CURLY = 125
const MAX_META_DATA_SIZE = 1024 * 1024

export interface HeapSnapshotSections {
  readonly edges: ByteRange
  readonly locations: ByteRange
  readonly metaData: any
  readonly nodes: ByteRange
  readonly strings: ByteRange
}

const getStart = (buffer: Buffer, name: string, offset: number): number => {
  const token = `"${name}":`
  const tokenIndex = buffer.indexOf(token, offset, 'latin1')
  if (tokenIndex === -1) {
    return -1
  }
  const bracketIndex = buffer.indexOf('[', tokenIndex + token.length, 'latin1')
  return bracketIndex === -1 ? -1 : bracketIndex + 1
}

const getNumbersSection = (buffer: Buffer, name: string, offset: number): ByteRange | undefined => {
  const start = getStart(buffer, name, offset)
  if (start === -1) {
    return undefined
  }
  const end = buffer.indexOf(CHAR_CLOSING_BRACKET, start)
  return end === -1 ? undefined : { end, start }
}

const isWhitespace = (code: number): boolean => {
  return code === 32 || code === 10 || code === 13 || code === 9
}

const getPreviousTokenIndex = (buffer: Buffer, index: number): number => {
  while (index > 0 && isWhitespace(buffer[index])) {
    index--
  }
  return index
}

const getStringsSection = (buffer: Buffer, offset: number): ByteRange | undefined => {
  const start = getStart(buffer, TokenType.Strings, offset)
  if (start === -1) {
    return undefined
  }
  // The strings are the last section, so the file must end with ]}
  const curlyIndex = getPreviousTokenIndex(buffer, buffer.length - 1)
  if (buffer[curlyIndex] !== CHAR_CLOSING_CURLY) {
    return undefined
  }
  const end = getPreviousTokenIndex(buffer, curlyIndex - 1)
  return end < start || buffer[end] !== CHAR_CLOSING_BRACKET ? undefined : { end, start }
}

/**
 * Finds the byte ranges of all sections of a heap snapshot.
 * Returns undefined when the snapshot doesn't have the layout that V8 writes when allocation tracking is off.
 */
export const getHeapSnapshotSections = (buffer: Buffer): HeapSnapshotSections | undefined => {
  const metaData = parseHeapSnapshotMetaData(buffer.toString('latin1', 0, Math.min(buffer.length, MAX_META_DATA_SIZE)))
  if (metaData === EMPTY_DATA || (metaData.data as any).trace_function_count) {
    return undefined
  }
  const nodes = getNumbersSection(buffer, TokenType.Nodes, metaData.endIndex)
  const edges = nodes && getNumbersSection(buffer, TokenType.Edges, nodes.end)
  const locations = edges && getNumbersSection(buffer, TokenType.Locations, edges.end)
  const strings = locations && getStringsSection(buffer, locations.end)
  if (!nodes || !edges || !locations || !strings) {
    return undefined
  }
  return { edges, locations, metaData: metaData.data, nodes, strings }
}
