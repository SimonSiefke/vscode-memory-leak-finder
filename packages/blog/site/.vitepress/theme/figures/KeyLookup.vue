<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

const fixed = ref(false)
const lookup = computed(() => (fixed.value ? 'my.extension-tree' : 'tree'))
</script>

<template>
  <Fig title="Which entry does delete() find?" caption="Map.prototype.delete() returns false for a missing key. It does not throw.">
    <div class="Choice" role="group" aria-label="Key">
      <button type="button" :aria-pressed="!fixed" @click="fixed = false">delete(id)</button>
      <button type="button" :aria-pressed="fixed" @click="fixed = true">delete(key)</button>
    </div>
    <div class="Lookup">
      <span class="LookupKey">{{ lookup }}</span>
      <span aria-hidden="true">→</span>
      <span class="LookupEntry" :class="fixed ? 'gone' : 'leak'">my.extension-tree</span>
    </div>
    <p class="Result" aria-live="polite">
      {{ fixed ? 'Returns true. The provider is removed.' : 'Returns false. The provider stays in the map.' }}
    </p>
  </Fig>
</template>
