<script setup lang="ts">
import { computed } from 'vue'
import Fig from './Fig.vue'

interface Bar {
  readonly label: string
  readonly value: number
  readonly kind?: 'leak' | 'ok'
}
const props = defineProps<{ title: string; caption?: string; unit?: string; items: readonly Bar[]; legend?: readonly [string, string] }>()
const max = computed(() => Math.max(...props.items.map((item) => item.value)))
const format = (value: number) => value.toLocaleString('en-US') + (props.unit ? ` ${props.unit}` : '')
</script>

<template>
  <Fig :title="title" :caption="caption">
    <p v-if="legend" class="Legend">
      <span class="Key leak">{{ legend[0] }}</span>
      <span class="Key ok">{{ legend[1] }}</span>
    </p>
    <ul class="Bars">
      <li v-for="(item, i) of items" :key="i">
        <span class="BarLabel">{{ item.label }}</span>
        <span class="BarTrack">
          <span class="Bar" :class="item.kind ?? 'leak'" :style="{ width: `${(item.value / max) * 78}%` }"></span>
          <span class="BarValue">{{ format(item.value) }}</span>
        </span>
      </li>
    </ul>
  </Fig>
</template>
