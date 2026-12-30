<script setup lang="ts">
import { ref } from 'vue'
import Fig from './Fig.vue'

const runs = ref(12)
</script>

<template>
  <Fig
    title="Entries in the store"
    caption="Every event has already fired. The entries on the left are disposed, but the store still holds them."
  >
    <div class="Sliders">
      <label
        >One-time listeners <output>{{ runs }}</output><input v-model.number="runs" type="range" min="0" max="37"
      /></label>
    </div>
    <div class="Pair">
      <div>
        <p><code>listener.dispose()</code></p>
        <div class="Cells"><i v-for="n of runs" :key="n" class="leak"></i></div>
        <p class="Result">{{ runs }} entries</p>
      </div>
      <div>
        <p><code>store.delete(listener)</code></p>
        <div class="Cells"></div>
        <p class="Result">0 entries</p>
      </div>
    </div>
  </Fig>
</template>
