import { stat } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import type { Chunk, ParsedChunk } from '../ParseChunks/ParseChunks.ts'
import type { OnStringsChunk } from '../StringsEncoder/StringsEncoder.ts'
import { decodeArray } from '../DecodeArray/DecodeArray.ts'
import { getHeapSnapshotSections } from '../GetHeapSnapshotSections/GetHeapSnapshotSections.ts'
import { createHelperWorker } from '../HelperWorker/HelperWorker.ts'
import { parseChunks } from '../ParseChunks/ParseChunks.ts'
import { readFileBlocks } from '../ReadFileBlocks/ReadFileBlocks.ts'
import { splitNumbersRange, splitStringsRange } from '../SplitByteRange/SplitByteRange.ts'

const CHUNK_SIZE = 8 * 1024 * 1024
// JSON.parse needs the whole chunk as one string, which can be at most 512 MiB in V8
const MAX_STRINGS_CHUNK_SIZE = 200 * 1024 * 1024
// Peak memory usage relative to the file size, including the parsed result
const MEMORY_FACTOR = 5
const BYTES_PER_THREAD = 16 * 1024 * 1024
const MAX_THREADS = 4

const getThreadCount = (size: number): number => {
  return Math.max(1, Math.min(MAX_THREADS, availableParallelism(), Math.ceil(size / BYTES_PER_THREAD)))
}

const concatNumbers = (chunks: readonly Uint32Array[]): Uint32Array<ArrayBuffer> => {
  let length = 0
  for (const chunk of chunks) {
    length += chunk.length
  }
  const result = new Uint32Array(length)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }
  return result
}

/**
 * Parses a heap snapshot file by loading it into memory and parsing it with multiple threads.
 * Returns undefined when the file can't be parsed this way and the streaming parser should be used.
 *
 * Strings are passed to onStringsChunk before the numbers are parsed, so that another thread can already decode them.
 */
export const parseFromFileFast = async (path: string, options: { onStringsChunk?: OnStringsChunk; parseStrings?: boolean }) => {
  const { size } = await stat(path)
  // The streaming parser is slower, but needs less memory
  if (size === 0 || size * MEMORY_FACTOR > process.availableMemory()) {
    return undefined
  }
  const buffer = Buffer.from(new SharedArrayBuffer(size))
  await using stack = new AsyncDisposableStack()
  const helpers = Array.from({ length: getThreadCount(size) - 1 }, () => stack.use(createHelperWorker()))

  // This thread takes part in the work, so that no time is lost while the helpers are starting
  const runOnAllThreads = async <T>(method: string, fn: (...params: any[]) => T, ...params: readonly unknown[]): Promise<readonly T[]> => {
    const counter = new Int32Array(new SharedArrayBuffer(4))
    const helperResults = Promise.all(helpers.map((helper) => helper.invoke(method, ...params, counter)))
    // Avoid an unhandled rejection when this thread fails first
    helperResults.catch(() => {})
    const ownResult = fn(...params, counter)
    return [ownResult, ...(await helperResults)]
  }

  await runOnAllThreads('HeapSnapshot.readFileBlocks', readFileBlocks, path, buffer)

  const sections = getHeapSnapshotSections(buffer)
  if (!sections) {
    return undefined
  }
  const { metaData } = sections

  const parse = async (chunks: readonly Chunk[]): Promise<readonly any[]> => {
    const parsed: any[] = []
    const results = await runOnAllThreads<readonly ParsedChunk[]>('HeapSnapshot.parseChunks', parseChunks, buffer, chunks)
    for (const { data, index } of results.flat()) {
      parsed[index] = data
    }
    return parsed
  }

  const strings: string[] = []
  const addStrings: OnStringsChunk = (chunk) => {
    for (const string of JSON.parse(decodeArray(chunk))) {
      strings.push(string)
    }
  }

  if (options.parseStrings) {
    const chunks = splitStringsRange(buffer, sections.strings, CHUNK_SIZE)
    if (chunks.some((chunk) => chunk.end - chunk.start > MAX_STRINGS_CHUNK_SIZE)) {
      return undefined
    }
    const onStringsChunk = options.onStringsChunk ?? addStrings
    for (const stringsChunk of await parse(chunks.map((chunk) => ({ ...chunk, type: 'strings' })))) {
      onStringsChunk(stringsChunk)
    }
  }

  const ranges = [sections.nodes, sections.edges, sections.locations].map((range) => splitNumbersRange(buffer, range, CHUNK_SIZE))
  const parsedNumbers = await parse(ranges.flat().map((chunk) => ({ ...chunk, type: 'numbers' })))
  let offset = 0
  const [nodes, edges, locations] = ranges.map(({ length }) => concatNumbers(parsedNumbers.slice(offset, (offset += length))))
  if (
    nodes.length !== metaData.node_count * metaData.meta.node_fields.length ||
    edges.length !== metaData.edge_count * metaData.meta.edge_fields.length
  ) {
    // The streaming parser reports the detailed error
    return undefined
  }
  return {
    edge_count: metaData.edge_count,
    edges,
    locations,
    meta: metaData.meta,
    metaData: metaData.meta,
    node_count: metaData.node_count,
    nodes,
    strings,
    traceFunctionInfos: new Uint32Array(0),
    traceTree: new Uint32Array(0),
    traceTreeParents: new Uint32Array(0),
  }
}
