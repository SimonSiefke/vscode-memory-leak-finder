<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

interface Series {
  readonly name: string
  readonly kind: 'leak' | 'ok'
  readonly values: readonly number[]
}
const props = defineProps<{
  title: string
  caption?: string
  x: readonly number[]
  xLabel: string
  unit: string
  series: readonly Series[]
}>()
const max = computed(() => {
  const highest = Math.max(...props.series.flatMap((item) => item.values))
  const step = 10 ** Math.floor(Math.log10(highest))
  return [1, 1.5, 2, 3, 4, 5, 10].map((factor) => factor * step).find((value) => value >= highest) ?? highest
})
const left = (value: number) => ((value - props.x[0]) / (props.x.at(-1)! - props.x[0])) * 100
const top = (value: number) => 100 - (value / max.value) * 100
const points = (values: readonly number[]) => values.map((value, i) => `${left(props.x[i])},${top(value)}`).join(' ')
const format = (value: number) => value.toLocaleString('en-US')

const active = ref(-1)
const move = (event: PointerEvent) => {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const position = ((event.clientX - box.left) / box.width) * 100
  const distances = props.x.map((value) => Math.abs(left(value) - position))
  active.value = distances.indexOf(Math.min(...distances))
}
</script>

<template>
  <Fig
    :title="title"
    :caption="caption"
    :columns="[xLabel, ...series.map((item) => `${item.name} (${unit})`)]"
    :rows="x.map((value, i) => [value, ...series.map((item) => item.values[i])])"
  >
    <p class="Legend">
      <span v-for="item of series" :key="item.name" class="Key" :class="item.kind">
        {{ item.name }}<b v-if="active >= 0">{{ format(item.values[active]) }}</b>
      </span>
      <span v-if="active >= 0">{{ xLabel }} {{ format(x[active]) }}</span>
    </p>
    <div class="Plot" @pointermove="move" @pointerleave="active = -1">
      <span class="PlotMax">{{ format(max) }} {{ unit }}</span>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" :aria-label="`${title}. The values are in the table below.`">
        <line v-for="y of [0, 50]" :key="y" class="Grid" x1="0" x2="100" :y1="y" :y2="y" />
        <line class="Axis" x1="0" x2="100" y1="100" y2="100" />
        <line v-if="active >= 0" class="Axis" y1="0" y2="100" :x1="left(x[active])" :x2="left(x[active])" />
        <polyline v-for="item of series" :key="item.name" class="Line" :class="item.kind" :points="points(item.values)" />
      </svg>
      <span
        v-for="item of series"
        :key="item.name"
        class="Dot"
        :class="item.kind"
        :style="{
          left: `${left(x[active >= 0 ? active : x.length - 1])}%`,
          top: `${top(item.values[active >= 0 ? active : x.length - 1])}%`,
        }"
      ></span>
    </div>
    <p class="PlotAxis">
      <span>{{ format(x[0]) }}</span><span>{{ xLabel }}</span
      ><span>{{ format(x.at(-1)!) }}</span>
    </p>
  </Fig>
</template>
