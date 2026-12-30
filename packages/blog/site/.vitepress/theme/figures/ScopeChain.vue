<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

const updates = ref(4)
const shared = ref(false)
const items = computed(() => Array.from({ length: updates.value }, (_, i) => updates.value - i))
</script>

<template>
  <Fig
    title="Groups in memory after each update"
    caption="Every update closes the previous group and opens a new one. Only the newest group is open."
  >
    <div class="Choice" role="group" aria-label="Getter">
      <button type="button" :aria-pressed="!shared" @click="shared = false">Getter per group</button>
      <button type="button" :aria-pressed="shared" @click="shared = true">One getter</button>
    </div>
    <div class="Sliders">
      <label
        >Updates <output>{{ updates }}</output><input v-model.number="updates" type="range" min="1" max="12"
      /></label>
    </div>
    <ol class="Chain">
      <li v-for="(id, i) of items" :key="id" :class="i === 0 ? 'live' : shared ? 'gone' : 'leak'">
        <span class="ChainNode">Group {{ id }}</span>
        <span v-if="i < items.length - 1 && !shared" class="ChainLink">getter, scope, map</span>
      </li>
    </ol>
    <p class="Result" aria-live="polite">In memory: {{ shared ? 1 : updates }}. Open: 1.</p>
  </Fig>
</template>
