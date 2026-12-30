<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

// Three adjacent records from the second heap snapshot.
const records = [
  {
    code: 'class Theme {}',
    count: 2,
    name: 'Theme',
    nameIndex: 13_936,
    type: 'object',
    values: [329_970, 106, 4, 0],
  },
  {
    code: "    window.addEventListener('focus', () => this.refresh())",
    count: 22,
    name: '',
    nameIndex: 1,
    type: 'closure',
    values: [329_976, 106, 12, 37],
  },
  {
    code: '  constructor(path) {',
    count: 23,
    name: 'Preview',
    nameIndex: 12_966,
    type: 'object',
    values: [330_018, 106, 9, 13],
  },
] as const
const fields = ['object_index', 'script_id', 'line', 'column']
const selected = ref(1)
const record = computed(() => records[selected.value])
const key = computed(() => record.value.values.slice(1).join(':'))
</script>

<template>
  <Fig title="From a location record to a key" caption="Values from the second snapshot of preview.mjs. Select a record.">
    <div class="Records" role="group" aria-label="Location records">
      <span aria-hidden="true">locations: [ …</span>
      <button v-for="(item, i) of records" :key="i" type="button" :aria-pressed="i === selected" @click="selected = i">
        {{ item.values.join(', ') }}
      </button>
      <span aria-hidden="true">… ]</span>
    </div>
    <dl class="RecordFields" aria-live="polite">
      <div v-for="(field, i) of fields" :key="field" :class="{ part: i > 0 }">
        <dt>{{ field }}</dt>
        <dd>{{ record.values[i] }}</dd>
      </div>
    </dl>
    <div class="RecordTargets">
      <div>
        <p>The object</p>
        <p class="RecordValue">{{ record.type }}, name {{ record.nameIndex }}</p>
        <p class="RecordValue">strings[{{ record.nameIndex }}] = '{{ record.name }}'</p>
      </div>
      <div class="part">
        <p>Its position in the source code</p>
        <pre
          class="RecordCode"
        ><span>{{ record.values[2] + 1 }}  </span>{{ record.code.slice(0, record.values[3]) }}<mark>{{ record.code[record.values[3]] }}</mark>{{ record.code.slice(record.values[3] + 1) }}</pre>
      </div>
    </div>
    <p class="RecordKey">
      <span
        >counts['<b>{{ key }}</b
        >']</span
      >
      <span>{{ record.count }} objects have this key</span>
    </p>
  </Fig>
</template>
