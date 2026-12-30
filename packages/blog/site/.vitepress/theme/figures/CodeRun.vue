<script setup lang="ts">
import { computed, ref } from 'vue'
import { cycleAt, cycles, starts, usePlayer, warmup } from './cycles'
import Fig from './Fig.vue'
import PlayerBar from './PlayerBar.vue'
import { data as code } from './source.data'

const row = 19
const char = 6.62
const firstDot = 434
const gap = 11.4
const flight = 0.5

// The lines that run in each cycle, in order. Lines and columns start at 0, as in the snapshot.
const run = [20, 21, 22, 23, 11, 12, 24]
// The rest of the cycle is for the last objects to arrive.
const busy = 0.6
const step = (line: number) => (run.indexOf(line) / run.length) * busy

interface Item {
  readonly cycle: number
  readonly from: readonly [line: number, column: number]
  readonly line: number
  readonly slot: number
}
const items: Item[] = [{ cycle: 1, from: [20, 12], line: 4, slot: 1 }]
for (let cycle = 1; cycle <= cycles; cycle++) {
  items.push(
    { cycle, from: [21, 19], line: 6, slot: cycle },
    { cycle, from: [23, 18], line: 9, slot: cycle },
    { cycle, from: [11, 38], line: 11, slot: cycle - 1 },
    { cycle, from: [12, 37], line: 12, slot: cycle - 1 },
  )
}
const functions = [4, 6, 9, 14, 15, 16, 19]
const recentFile = 6
const kept = 5

const root = ref<HTMLElement>()
const { playing, seek, time, toggle } = usePlayer(root)
const now = computed(() => cycleAt(time.value))
const active = computed(() => {
  const current = now.value
  return current === 0 || current === cycles ? undefined : run[Math.floor(((current % 1) / busy) * run.length)]
})
const secondsSince = (cycle: number, line: number) => {
  const start = starts[cycle - 1]
  return time.value - start - (starts[cycle] - start) * step(line)
}
const flightTime = (cycle: number, line: number) => Math.min(flight, (starts[cycle] - starts[cycle - 1]) * (1 - step(line)) * 0.95)
const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3

const dots = computed(() =>
  items.flatMap((item) => {
    const age = secondsSince(item.cycle, item.from[0])
    if (age <= 0) {
      return []
    }
    let { slot } = item
    let opacity = 1
    if (item.line === recentFile) {
      // The list drops its oldest entry on line 23, in each cycle after the fifth.
      let shifts = 0
      for (let cycle = kept + 1; cycle <= cycles; cycle++) {
        shifts += ease(secondsSince(cycle, 22) / 0.25)
      }
      slot -= shifts
      opacity = Math.max(0, Math.min(1, slot))
      if (opacity === 0) {
        return []
      }
    }
    const t = ease(age / flightTime(item.cycle, item.from[0]))
    const [line, column] = item.from
    const x0 = column * char
    const y0 = (line + 0.5) * row
    const x1 = firstDot + slot * gap
    const y1 = (item.line + 0.5) * row
    // A quadratic curve that leaves the code to the right.
    const xc = Math.max(x0, x1) + 30
    const u = 1 - t
    return [
      {
        added: item.cycle > warmup,
        key: `${item.line}:${item.cycle}`,
        opacity,
        r: 4.2 + 3 * Math.sin(Math.PI * t),
        x: u * u * x0 + 2 * u * t * xc + t * t * x1,
        y: u * u * y0 + 2 * u * t * y0 + t * t * y1,
      },
    ]
  }),
)
const counts = computed(() => {
  const landed = (line: number, from: number) => {
    let count = 0
    while (count < cycles && secondsSince(count + 1, from) > flightTime(count + 1, from) * 0.6) {
      count++
    }
    return count + (functions.includes(line) ? 1 : 0)
  }
  return [
    { count: Math.min(2, landed(4, 20)), line: 4 },
    { count: Math.min(kept + 1, landed(6, 21)), line: 6 },
    { count: landed(9, 23), line: 9 },
    { count: landed(11, 11), line: 11 },
    { count: landed(12, 12), line: 12 },
  ]
})
</script>

<template>
  <Fig
    title="Where the objects are counted"
    caption="Each cycle runs openAndClose. A new object flies from the line that creates it to the position that V8 stores for it. The gray dots are the classes and functions themselves."
  >
    <div ref="root" class="CodeRun">
      <svg
        viewBox="0 0 726 513"
        role="img"
        aria-label="The code of preview.mjs with a row of dots next to each class and function. The rows of Preview and its two listeners get one more dot in each cycle. The row of RecentFile stops at five instances."
      >
        <rect v-if="active !== undefined" class="CodeRunLine" x="-6" :y="active * row" width="738" :height="row" rx="3" />
        <foreignObject x="0" y="0" width="430" height="513">
          <pre class="CodeRunCode shiki" v-html="code"></pre>
        </foreignObject>
        <circle v-for="line of functions" :key="line" class="CodeRunFunction" :cx="firstDot" :cy="(line + 0.5) * row" r="4.2" />
        <circle
          v-for="dot of dots"
          :key="dot.key"
          :class="dot.added ? 'leak' : 'ok'"
          :cx="dot.x"
          :cy="dot.y"
          :r="dot.r"
          :opacity="dot.opacity"
        />
        <text v-for="{ count, line } of counts" :key="line" x="722" :y="(line + 0.5) * row + 4.5" text-anchor="end">{{ count }}</text>
      </svg>
    </div>
    <PlayerBar :playing="playing" :time="time" @seek="seek" @toggle="toggle" />
    <p class="Legend">
      <span class="Key ok">Created before the first snapshot</span>
      <span class="Key leak">Created after it</span>
    </p>
  </Fig>
</template>
