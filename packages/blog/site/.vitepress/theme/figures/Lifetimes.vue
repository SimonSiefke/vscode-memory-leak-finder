<script setup lang="ts">
import { computed, ref } from 'vue'
import { cycleAt, cycles, usePlayer, warmup } from './cycles'
import Fig from './Fig.vue'
import PlayerBar from './PlayerBar.vue'

const center = 350
const track = 3.35
const kept = 5
// Clockwise from 12 o'clock. The rest of the circle has the names.
const sweep = 285

interface Life {
  readonly from: number
  readonly radius: number
  readonly to: number
}
const bands = [
  { inner: 54, label: 'RecentFile', position: '7:1' },
  { inner: 84, label: 'Preview', position: '10:14' },
  { inner: 168, label: 'resize listener', position: '12:39' },
  { inner: 252, label: 'focus listener', position: '13:38' },
]
const lives: Life[] = bands.flatMap(({ inner }, band) =>
  Array.from({ length: cycles }, (_, i) =>
    band === 0
      ? { from: i, radius: inner + (i % (kept + 1)) * track, to: Math.min(cycles, i + kept) }
      : { from: i, radius: inner + i * track, to: cycles },
  ),
)

const root = ref<HTMLElement>()
const { playing, seek, time, toggle } = usePlayer(root)
const now = computed(() => cycleAt(time.value))

const point = (cycle: number, radius: number) => {
  const angle = ((cycle / cycles) * sweep * Math.PI) / 180
  return [center + Math.sin(angle) * radius, center - Math.cos(angle) * radius] as const
}
const arc = (from: number, to: number, radius: number) => {
  const [x0, y0] = point(from, radius)
  const [x1, y1] = point(to, radius)
  const large = ((to - from) / cycles) * sweep > 180 ? 1 : 0
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}
const arcs = computed(() =>
  lives
    .filter((life) => life.from < now.value)
    .map((life) => {
      const ended = life.to < cycles && life.to <= now.value
      return {
        class: ended ? 'ended' : life.from >= warmup ? 'leak' : 'ok',
        d: arc(life.from, Math.min(life.to, now.value), life.radius),
        key: `${life.radius}:${life.from}`,
      }
    }),
)
const hand = computed(() => ({ from: point(now.value, 46), to: point(now.value, 330) }))
const ticks = [
  { cycle: warmup, label: '5' },
  { cycle: 10, label: '10' },
  { cycle: 15, label: '15' },
  { cycle: 20, label: '20' },
].map((tick) => ({ ...tick, inner: point(tick.cycle, 46), outer: point(tick.cycle, 330), text: point(tick.cycle, 341) }))
</script>

<template>
  <Fig
    title="How long the objects live"
    caption="One arc is one object. It starts in the cycle that creates the object, and ends when the garbage collector has removed it. Measured with a heap snapshot after each cycle."
  >
    <div ref="root" class="Lifetimes">
      <svg
        viewBox="0 0 700 700"
        role="img"
        aria-label="A clock with 22 cycles. In three wide bands for Preview and its two listeners, each cycle adds an arc that never ends. In the narrow band of RecentFile, each arc ends after five cycles."
      >
        <g v-for="tick of ticks" :key="tick.cycle">
          <line class="LifetimesTick" :x1="tick.inner[0]" :y1="tick.inner[1]" :x2="tick.outer[0]" :y2="tick.outer[1]" />
          <text class="LifetimesQuiet" :x="tick.text[0]" :y="tick.text[1] + 5" text-anchor="middle">{{ tick.label }}</text>
        </g>
        <path v-for="item of arcs" :key="item.key" :class="item.class" :d="item.d" />
        <line class="LifetimesHand" :x1="hand.from[0]" :y1="hand.from[1]" :x2="hand.to[0]" :y2="hand.to[1]" />
        <g v-for="(band, i) of bands" :key="band.label">
          <text :x="center - 12" :y="center - band.inner - (i ? 32 : 4)" text-anchor="end">{{ band.label }}</text>
          <text v-if="i" class="LifetimesQuiet" :x="center - 12" :y="center - band.inner - 13" text-anchor="end">{{ band.position }}</text>
        </g>
        <text class="LifetimesCycle" :x="center" :y="center + 13" text-anchor="middle">{{ Math.ceil(now) }}</text>
      </svg>
    </div>
    <PlayerBar :playing="playing" :time="time" @seek="seek" @toggle="toggle" />
    <p class="Legend">
      <span class="Key ok">Created before the first snapshot</span>
      <span class="Key leak">Created after it</span>
      <span class="Key">Collected</span>
    </p>
  </Fig>
</template>
