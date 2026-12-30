<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import clusters from './clusters.json'
import Fig from './Fig.vue'

interface Dot {
  readonly added: boolean
  readonly byName: readonly [number, number]
  readonly byPosition: readonly [number, number]
  readonly delay: number
}
// Radius of the packed circles before they were scaled to 1.
const packed = 44.165
const golden = Math.PI * (3 - Math.sqrt(5))
const spiral = (i: number, spacing: number): [number, number] => {
  const radius = Math.sqrt(i + 0.5) * spacing
  return [Math.cos(i * golden) * radius, Math.sin(i * golden) * radius]
}
const total = clusters.reduce((sum, [, , before, added]) => sum + before + added, 0)
const dots: Dot[] = []
for (const [x, y, before, added] of clusters) {
  for (let i = 0; i < before + added; i++) {
    const [dx, dy] = before + added === 1 ? [0, 0] : spiral(i, 0.95 / packed)
    // 389 has no common factor with 1,028, so that each dot gets its own place.
    const place = (dots.length * 389) % total
    dots.push({
      added: i >= before,
      byName: spiral(place, 0.9 / Math.sqrt(total)),
      byPosition: [x + dx, y + dy],
      delay: Math.sqrt(place / total) * 0.35,
    })
  }
}
const grown = clusters.filter((cluster) => cluster[3] > 0)
const positions = ['13:38', '12:39']

const canvas = ref<HTMLCanvasElement>()
const byPosition = ref(false)
let progress = 0
let last = 0
let frame = 0
let resizeObserver: ResizeObserver | undefined
let themeObserver: MutationObserver | undefined

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

const draw = () => {
  const element = canvas.value
  if (!element) {
    return
  }
  const { clientHeight: height, clientWidth: width } = element
  const ratio = window.devicePixelRatio || 1
  element.width = Math.round(width * ratio)
  element.height = Math.round(height * ratio)
  const context = element.getContext('2d')!
  const style = getComputedStyle(element)
  const color = (name: string) => style.getPropertyValue(name).trim()
  context.scale(ratio, ratio)
  const radius = Math.min(width, height) / 2 - 4
  const size = (radius / packed) * 0.72
  for (const added of [false, true]) {
    context.fillStyle = color(added ? '--leak' : '--ok')
    context.beginPath()
    for (const dot of dots) {
      if (dot.added === added) {
        const t = ease(Math.max(0, Math.min(1, (progress - dot.delay) / 0.65)))
        const x = width / 2 + (dot.byName[0] + (dot.byPosition[0] - dot.byName[0]) * t) * radius
        const y = height / 2 + (dot.byName[1] + (dot.byPosition[1] - dot.byName[1]) * t) * radius
        context.moveTo(x + size, y)
        context.arc(x, y, size, 0, Math.PI * 2)
      }
    }
    context.fill()
  }
  if (progress > 0.9) {
    context.globalAlpha = (progress - 0.9) * 10
    context.font = `600 13px ${style.fontFamily}`
    context.textAlign = 'center'
    for (const [i, [x, y, before, added]] of grown.entries()) {
      const text = `${positions[i]}  +17`
      const offset = (Math.sqrt(before + added) * 0.95 * radius) / packed + 20
      const top = height / 2 + y * radius + (y > 0 ? offset : 6 - offset)
      const labelWidth = context.measureText(text).width + 12
      context.fillStyle = color('--bg')
      context.beginPath()
      context.roundRect(width / 2 + x * radius - labelWidth / 2, top - 15, labelWidth, 21, 4)
      context.fill()
      context.fillStyle = color('--text')
      context.fillText(text, width / 2 + x * radius, top)
    }
  }
}
const tick = (time: number) => {
  frame = 0
  const target = byPosition.value ? 1 : 0
  const step = last ? (time - last) / 1400 : 0
  last = time
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    progress = target
  } else {
    progress = target ? Math.min(1, progress + step) : Math.max(0, progress - step)
  }
  draw()
  if (progress === target) {
    last = 0
  } else {
    request()
  }
}
const request = () => {
  frame ||= requestAnimationFrame(tick)
}
watch(byPosition, request)

onMounted(() => {
  resizeObserver = new ResizeObserver(request)
  resizeObserver.observe(canvas.value!)
  themeObserver = new MutationObserver(request)
  themeObserver.observe(document.documentElement, { attributeFilter: ['class'] })
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  resizeObserver?.disconnect()
  themeObserver?.disconnect()
})
</script>

<template>
  <Fig
    title="1,028 unnamed functions, grouped by name and by position"
    caption="All functions without a name in the second snapshot, including the ones of Node.js. One dot is one function object."
  >
    <div class="Choice" role="group" aria-label="Group by">
      <button type="button" :aria-pressed="!byPosition" @click="byPosition = false">By name</button>
      <button type="button" :aria-pressed="byPosition" @click="byPosition = true">By position</button>
    </div>
    <canvas
      ref="canvas"
      class="Clusters"
      role="img"
      aria-label="By name, all 1,028 dots form one group that contains 34 new functions. By position, they form 311 groups. Two of them contain 17 new functions each."
    ></canvas>
    <p class="Legend">
      <span class="Key ok">In the first snapshot</span>
      <span class="Key leak">Added by 17 more cycles</span>
    </p>
    <p class="Result" aria-live="polite">
      {{
        byPosition
          ? '311 groups. Two grew by 17, at line 12 and line 13 of preview.mjs. The other 309 did not grow.'
          : 'One group, anonymous, grew from 994 to 1,028.'
      }}
    </p>
  </Fig>
</template>
