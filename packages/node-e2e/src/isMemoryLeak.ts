import type { MemoryGrowth } from './types.ts'

// Growth has to be large per cycle and in total. The resident set size is much noisier than the heap.
export const isMemoryLeak = ({ cycles, external, heap, rss }: MemoryGrowth): boolean =>
  (heap >= 200 && heap * cycles >= 20_000) || (external >= 200 && external * cycles >= 20_000) || (rss >= 2000 && rss * cycles >= 2_000_000)
