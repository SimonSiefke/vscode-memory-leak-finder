<script setup lang="ts">
import { computed } from 'vue'
import Fig from './Fig.vue'

const props = defineProps<{
  title: string
  caption?: string
  axis: string
  unit: string
  items: readonly (readonly [string, number])[]
  /** Labels below the columns. All other columns are named in the tooltip and the table. */
  ticks: readonly string[]
}>()
const max = computed(() => Math.max(...props.items.map((item) => item[1])))
</script>

<template>
  <Fig :title="title" :caption="caption" :columns="[axis, unit]" :rows="items">
    <div class="Columns" role="img" :aria-label="`${title}. The values are in the table below.`">
      <div v-for="[label, value] of items" :key="label" class="Column" :data-tip="`${label}: ${value}`">
        <span v-if="value === max" class="ColumnValue">{{ value }}</span>
        <span class="ColumnBar" :style="{ height: `${(value / max) * 150}px` }"></span>
        <span class="ColumnTick">{{ ticks.includes(label) ? label : '' }}</span>
      </div>
    </div>
  </Fig>
</template>
