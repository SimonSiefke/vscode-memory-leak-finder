<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

const runs = ref(3)
const warmup = ref(0)
// The same rules as in the script of the post
const capped = (limit: number) => Math.min(warmup.value + runs.value, limit) - Math.min(warmup.value, limit)
const rows = computed(() =>
  [
    { name: 'Listener', note: 'one per cycle, never removed', delta: runs.value, leak: true },
    { name: 'HistoryItem', note: 'keeps the last 20', delta: capped(20), leak: false },
    { name: 'CacheEntry', note: '5 different keys', delta: capped(5), leak: false },
    { name: 'LazyService', note: 'created on first use', delta: capped(1), leak: false },
  ].map((row) => ({ ...row, reported: row.delta >= runs.value })),
)
const wrong = computed(() => rows.value.filter((row) => row.reported && !row.leak).length)
</script>

<template>
  <Fig
    title="Which classes does the rule report?"
    caption="A class is reported when it grows by at least the number of measured cycles. Only Listener leaks."
  >
    <div class="Sliders">
      <label
        >Measured cycles <output>{{ runs }}</output><input v-model.number="runs" type="range" min="1" max="37"
      /></label>
      <label
        >Warmup cycles <output>{{ warmup }}</output><input v-model.number="warmup" type="range" min="0" max="25"
      /></label>
    </div>
    <ul class="Bars">
      <li v-for="row of rows" :key="row.name">
        <span class="BarLabel"
          ><code>{{ row.name }}</code> {{ row.note }}</span
        >
        <span class="BarTrack">
          <span class="Bar" :class="row.reported ? 'leak' : 'quiet'" :style="{ width: `${(row.delta / 37) * 68}%` }"></span>
          <span class="BarValue">+{{ row.delta }}{{ row.reported ? ' reported' : '' }}</span>
        </span>
      </li>
    </ul>
    <p class="Result" aria-live="polite">
      {{ wrong === 0 ? 'Only the leak is reported.' : `${wrong} of the reported classes ${wrong === 1 ? 'is' : 'are'} not a leak.` }}
    </p>
  </Fig>
</template>
