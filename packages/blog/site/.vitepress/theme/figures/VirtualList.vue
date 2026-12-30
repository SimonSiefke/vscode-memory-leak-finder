<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

const rowHeight = 36
const visible = 7
const total = 1000
const first = ref(0)
const rendered = ref(visible)
const rows = computed(() => Array.from({ length: visible }, (_, i) => first.value + i))
const scroll = (event: Event) => {
  const next = Math.min(Math.floor((event.target as HTMLElement).scrollTop / rowHeight), total - visible)
  rendered.value += Math.min(Math.abs(next - first.value), visible)
  first.value = next
}
</script>

<template>
  <Fig
    title="Scroll the list"
    :caption="`The list has ${total.toLocaleString('en-US')} rows, but only ${visible} templates. Each rendered row registers one hover.`"
  >
    <div class="VirtualList" tabindex="0" aria-label="Virtual list" @scroll.passive="scroll">
      <div :style="{ height: `${total * rowHeight}px` }">
        <div class="VirtualRows">
          <div v-for="row of rows" :key="row % visible" class="VirtualRow" :style="{ order: row - first }">
            <span>Row {{ row + 1 }}</span
            ><span>template {{ (row % visible) + 1 }}</span>
          </div>
        </div>
      </div>
    </div>
    <ul class="Bars">
      <li>
        <span class="BarLabel">Hovers in the template store</span>
        <span class="BarTrack"
          ><span class="Bar leak" :style="{ width: `${Math.min(rendered / 200, 1) * 78}%` }"></span
          ><span class="BarValue">{{ rendered }}</span></span
        >
      </li>
      <li>
        <span class="BarLabel">Hovers in the element store</span>
        <span class="BarTrack"
          ><span class="Bar ok" :style="{ width: `${(visible / 200) * 78}%` }"></span><span class="BarValue">{{ visible }}</span></span
        >
      </li>
    </ul>
  </Fig>
</template>
