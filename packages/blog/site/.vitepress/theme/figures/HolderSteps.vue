<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

const step = ref(0)
const calls = ['holder.value = first', 'trigger()', 'holder.value = second', 'editor closes'] as const
const states = {
  dispose: ['holds first', 'disposed for good', 'ignores second', 'second is never disposed'],
  clear: ['holds first', 'empty', 'holds second', 'second is disposed'],
} as const
const done = computed(() => step.value === calls.length - 1)
</script>

<template>
  <Fig title="The same calls with dispose() and clear() in trigger()">
    <div class="Choice" role="group" aria-label="Step">
      <button v-for="(call, i) of calls" :key="call" type="button" :aria-pressed="step === i" @click="step = i">
        {{ i + 1 }}. {{ call }}
      </button>
    </div>
    <div class="Pair">
      <div>
        <p><code>dispose()</code></p>
        <p class="State" :class="{ leak: done }" aria-live="polite">{{ states.dispose[step] }}</p>
      </div>
      <div>
        <p><code>clear()</code></p>
        <p class="State" :class="{ ok: done }" aria-live="polite">{{ states.clear[step] }}</p>
      </div>
    </div>
  </Fig>
</template>
