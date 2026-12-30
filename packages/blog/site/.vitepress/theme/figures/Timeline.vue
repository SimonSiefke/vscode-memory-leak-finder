<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

interface Span {
  readonly from: number
  readonly to: number
  readonly kind: 'work' | 'leak' | 'ok'
  readonly label?: string
}
interface Variant {
  readonly name: string
  readonly lanes: readonly { readonly name: string; readonly spans: readonly Span[] }[]
  /** Numbered moments. `lane` is the index of the lane that shows the marker. */
  readonly steps: readonly { readonly at: number; readonly lane: number; readonly text: string }[]
}
const props = defineProps<{ title: string; caption?: string; variants: readonly Variant[] }>()
const selected = ref(0)
const variant = computed(() => props.variants[selected.value])
</script>

<template>
  <Fig :title="title" :caption="caption">
    <div v-if="variants.length > 1" class="Choice" role="group" :aria-label="title">
      <button v-for="(item, i) of variants" :key="item.name" type="button" :aria-pressed="selected === i" @click="selected = i">
        {{ item.name }}
      </button>
    </div>
    <div class="Lanes">
      <div v-for="(lane, i) of variant.lanes" :key="lane.name" class="Lane">
        <span class="LaneName">{{ lane.name }}</span>
        <div class="LaneTrack">
          <span
            v-for="(span, j) of lane.spans"
            :key="j"
            class="Span"
            :class="span.kind"
            :style="{ left: `${span.from}%`, width: `calc(${span.to - span.from}% - 2px)` }"
            >{{ span.label }}</span
          >
          <template v-for="(step, j) of variant.steps" :key="j">
            <span v-if="step.lane === i" class="Marker" :style="{ left: `${step.at}%` }">{{ j + 1 }}</span>
          </template>
        </div>
      </div>
    </div>
    <ol class="Steps">
      <li v-for="step of variant.steps" :key="step.text">{{ step.text }}</li>
    </ol>
  </Fig>
</template>
