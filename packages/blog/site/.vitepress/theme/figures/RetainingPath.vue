<script setup lang="ts">
import Fig from './Fig.vue'

defineProps<{
  title: string
  caption?: string
  /** `via` is the property or variable of the previous object that holds this one. */
  nodes: readonly { readonly name: string; readonly via?: string; readonly note?: string; readonly kind?: 'live' | 'leak' }[]
}>()
</script>

<template>
  <Fig :title="title" :caption="caption">
    <ol class="Path">
      <li v-for="node of nodes" :key="node.name" :class="node.kind ?? 'leak'">
        <span v-if="node.via" class="PathVia">{{ node.via }}</span>
        <span class="PathNode">
          <code>{{ node.name }}</code>
          <span v-if="node.note">{{ node.note }}</span>
        </span>
      </li>
    </ol>
  </Fig>
</template>
