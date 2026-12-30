<script setup lang="ts">
import type { Post } from './posts.data'

defineProps<{ post: Post }>()

// Dates are plain days, so they must not shift with the time zone of the reader.
const format = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })
</script>

<template>
  <p class="PostMeta">
    <time :datetime="post.date">{{ format.format(new Date(post.date)) }}</time>
    <span>{{ post.minutes }} min read</span>
    <span v-if="post.tags.length">{{ post.tags.join(', ') }}</span>
  </p>
</template>
