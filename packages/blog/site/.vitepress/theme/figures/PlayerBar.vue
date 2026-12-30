<script setup lang="ts">
import { computed } from 'vue'
import { cycleAt, cycles, starts, warmup } from './cycles'

const props = defineProps<{ playing: boolean; time: number }>()
const emit = defineEmits<{ seek: [time: number]; toggle: [] }>()
const cycle = computed(() => Math.ceil(cycleAt(props.time)))
const input = (event: Event) => emit('seek', starts[Number((event.target as HTMLInputElement).value)] - 0.001)
</script>

<template>
  <div class="PlayerBar">
    <button type="button" :aria-label="playing ? 'Pause' : 'Play'" @click="emit('toggle')">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path :d="playing ? 'M4 3h3v10H4zM9 3h3v10H9z' : 'M4 2.5v11l9-5.5z'" />
      </svg>
    </button>
    <input type="range" min="0" :max="cycles" :value="cycle" aria-label="Cycle" @input="input" />
    <output
      >Cycle {{ cycle
      }}<span v-if="cycle === warmup || cycle === cycles">, {{ cycle === warmup ? 'first' : 'second' }} snapshot</span></output
    >
  </div>
</template>
