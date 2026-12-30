<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

const provider = 60
const cancel = ref(30)
const checked = ref(false)
const canceled = computed(() => cancel.value < provider)
const leaks = computed(() => canceled.value && !checked.value)
const result = computed(() => {
  if (!canceled.value) {
    return 'The result was delivered with its cache ID. The caller releases it later.'
  }
  return checked.value
    ? 'The provider result is dropped. The cache stays empty.'
    : 'The result is cached, but nobody received its cache ID. It stays in memory.'
})
</script>

<template>
  <Fig
    title="Cancel the request before or after the provider finishes"
    caption="The provider needs 60 ms. It ignores the cancellation, which the API allows."
  >
    <div class="Choice" role="group" aria-label="Code">
      <button type="button" :aria-pressed="!checked" @click="checked = false">Before the fix</button>
      <button type="button" :aria-pressed="checked" @click="checked = true">After the fix</button>
    </div>
    <div class="Sliders">
      <label
        >Cancel after <output>{{ cancel }} ms</output><input v-model.number="cancel" type="range" min="5" max="95" step="5"
      /></label>
    </div>
    <div class="Lanes">
      <div class="Lane">
        <span class="LaneName">Request in the editor</span>
        <div class="LaneTrack"><span class="Span work" :style="{ left: '0', width: `${Math.min(cancel, provider)}%` }"></span></div>
      </div>
      <div class="Lane">
        <span class="LaneName">Provider in the extension host</span>
        <div class="LaneTrack"><span class="Span work" :style="{ left: '0', width: `${provider}%` }"></span></div>
      </div>
      <div class="Lane">
        <span class="LaneName">Cache entry</span>
        <div class="LaneTrack">
          <span v-if="leaks" class="Span leak" :style="{ left: `${provider}%`, width: '40%' }">never released</span>
          <span v-else-if="!canceled" class="Span ok" :style="{ left: `${provider}%`, width: '40%' }">in use</span>
        </div>
      </div>
    </div>
    <p class="Result" aria-live="polite">{{ result }}</p>
  </Fig>
</template>
