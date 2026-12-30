<script setup lang="ts">
import { withBase } from 'vitepress'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { cycleAt, starts } from './cycles'
import Fig from './Fig.vue'
import PlayerBar from './PlayerBar.vue'

const video = ref<HTMLVideoElement>()
const source = ref<string>()
const time = ref(0)
const playing = ref(false)
const cycle = computed(() => Math.ceil(cycleAt(time.value)))
let visible = false
let frame = 0
let observer: IntersectionObserver | undefined
let themeObserver: MutationObserver | undefined

const tick = () => {
  frame = 0
  if (playing.value && visible) {
    time.value = video.value!.currentTime
    frame = requestAnimationFrame(tick)
  }
}
const update = () => {
  const element = video.value!
  if (playing.value && visible) {
    // The browser rejects this when the video is paused again before it starts.
    element.play().catch(() => {})
    frame ||= requestAnimationFrame(tick)
  } else {
    element.pause()
  }
}
const seek = (value: number) => {
  playing.value = false
  update()
  time.value = value
  video.value!.currentTime = value
}
const toggle = () => {
  if (!playing.value && time.value > starts.at(-1)! - 0.01) {
    video.value!.currentTime = 0
  }
  playing.value = !playing.value
  update()
}
// Each theme has its own video, because a video has no transparent background.
const setSource = async () => {
  const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  const next = withBase(`/retainers-${theme}.mp4`)
  if (next !== source.value) {
    source.value = next
    await nextTick()
    video.value!.currentTime = time.value
    update()
  }
}

onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    time.value = starts.at(-1)! - 0.001
  } else {
    playing.value = true
  }
  observer = new IntersectionObserver((entries) => {
    visible = entries.at(-1)!.isIntersecting
    if (visible && !source.value) {
      void setSource()
      themeObserver = new MutationObserver(setSource)
      themeObserver.observe(document.documentElement, { attributeFilter: ['class'] })
    }
    update()
  })
  observer.observe(video.value!)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  themeObserver?.disconnect()
})
</script>

<template>
  <Fig
    title="What keeps the objects in memory"
    caption="Left: window is the gray ball. It holds two listeners per preview, and each listener holds the preview. Right: the recentFiles array, which drops its oldest entry."
  >
    <div class="Retainers">
      <video
        ref="video"
        :src="source"
        width="1360"
        height="1000"
        muted
        loop
        playsinline
        preload="auto"
        aria-label="Each cycle connects one more preview to window through two listeners, until 22 previews surround it. The recentFiles array next to it never has more than five entries."
      ></video>
      <p class="RetainersWindow">
        <span
          ><b>{{ cycle }}</b> Preview</span
        >
        <span
          ><b>{{ cycle * 2 }}</b> listeners</span
        >
      </p>
      <p class="RetainersFiles">
        <b>{{ Math.min(5, cycle) }}</b> RecentFile
      </p>
    </div>
    <PlayerBar :playing="playing" :time="time" @seek="seek" @toggle="toggle" />
    <p class="Legend">
      <span class="Key ok">Created before the first snapshot</span>
      <span class="Key leak">Created after it</span>
    </p>
  </Fig>
</template>
