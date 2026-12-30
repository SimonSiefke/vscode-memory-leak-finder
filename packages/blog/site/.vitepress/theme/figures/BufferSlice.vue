<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

const size = 6_840_361
const percent = ref(0)
const rest = computed(() => Math.round((size * percent.value) / 100))
const format = (value: number) => `${value.toLocaleString('en-US')} bytes`
</script>

<template>
  <Fig title="Memory kept by the unfinished line" caption="The buffer has the size of the log file from the pull request.">
    <div class="Sliders">
      <label
        >Unfinished part of the file <output>{{ percent }}%</output><input v-model.number="percent" type="range" min="0" max="30"
      /></label>
    </div>
    <div class="BufferRow">
      <p>
        <code>slice()</code> <span>{{ format(size) }}</span>
      </p>
      <div class="Buffer">
        <i class="leak" :style="{ width: `${100 - percent}%` }"></i><i class="ok" :style="{ width: `${percent}%` }"></i>
      </div>
    </div>
    <div class="BufferRow">
      <p>
        <code>slice().clone()</code> <span>{{ format(rest) }}</span>
      </p>
      <div class="Buffer empty"><i class="ok" :style="{ width: `${percent}%`, marginLeft: `${100 - percent}%` }"></i></div>
    </div>
    <p class="Legend"><span class="Key leak">Already parsed, still in memory</span><span class="Key ok">Needed for the next read</span></p>
  </Fig>
</template>
