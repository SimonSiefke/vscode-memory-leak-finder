<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'
import fixes from './fixes.json'

const causes = [
  ['store', 'Owner lives longer than the object'],
  ['owner', 'Nothing disposes the object'],
  ['map', 'Entry stays in a collection'],
  ['late', 'Result arrives after disposal or cancellation'],
  ['key', 'Cleanup uses the wrong key or event'],
  ['pending', 'Timer, promise or one-time listener never ends'],
  ['ref', 'Reference keeps more than it needs'],
  ['other', 'Other'],
] as const
const groups = causes.map(([id, name]) => ({ id, name, fixes: fixes.filter((fix) => fix[2] === id) }))
const selected = ref<string>('late')
const group = computed(() => groups.find((item) => item.id === selected.value)!)
const url = (id: string | number) => `https://github.com/microsoft/vscode/pull/${id}`
</script>

<template>
  <Fig
    title="210 merged fixes by cause"
    caption="One square is one pull request. Select a row to list its pull requests. Some fixes have several causes, and the chart shows the main one."
  >
    <ul class="Causes">
      <li v-for="item of groups" :key="item.id">
        <button type="button" :aria-pressed="selected === item.id" @click="selected = item.id">
          <span class="CauseName">{{ item.name }}</span>
          <span class="CauseCount">{{ item.fixes.length }}</span>
          <span class="Squares" aria-hidden="true"><i v-for="fix of item.fixes" :key="fix[0]"></i></span>
        </button>
      </li>
    </ul>
    <p class="FigTitle CauseTitle" aria-live="polite">{{ group.name }}</p>
    <ul class="Fixes">
      <li v-for="fix of group.fixes" :key="fix[0]">
        <a :href="url(fix[0])">#{{ fix[0] }}</a> {{ fix[1] }}
      </li>
    </ul>
  </Fig>
</template>
