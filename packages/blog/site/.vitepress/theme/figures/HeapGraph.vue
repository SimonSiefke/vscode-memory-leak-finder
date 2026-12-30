<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Fig from './Fig.vue'
import graph from './graph.json'

type Node = readonly [x: number, y: number, z: number, name: string, size: number, path: number, released: number]
const nodes = graph.nodes as unknown as readonly Node[]
const canvas = ref<HTMLCanvasElement>()
const removed = ref(false)
const hovered = ref('')
const named = new Set(['Application', 'Emitter', 'listener closure', 'Session', 'Document'])
let yaw = 0.2
let pitch = 0.25
let presence = 1
let spinning = false
let frame = 0
let drag: { x: number; y: number } | undefined
let projected: { x: number; y: number; scale: number }[] = []
let observer: IntersectionObserver | undefined
let themeObserver: MutationObserver | undefined
let resizeObserver: ResizeObserver | undefined
let visible = false

const draw = () => {
  const element = canvas.value
  if (!element) {
    return
  }
  const { clientHeight: height, clientWidth: width } = element
  const ratio = window.devicePixelRatio || 1
  if (element.width !== Math.round(width * ratio) || element.height !== Math.round(height * ratio)) {
    element.width = Math.round(width * ratio)
    element.height = Math.round(height * ratio)
  }
  const context = element.getContext('2d')!
  const style = getComputedStyle(element)
  const color = (name: string) => style.getPropertyValue(name).trim()
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, width, height)
  const radius = Math.min(width * 0.44, height * 0.56)
  const [sinY, cosY, sinX, cosX] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)]
  projected = nodes.map(([x, y, z]) => {
    const x1 = x * cosY + z * sinY
    const z1 = z * cosY - x * sinY
    const y1 = y * cosX - z1 * sinX
    const scale = 2.6 / (2.6 + z1 * cosX + y * sinX)
    return { x: width / 2 + x1 * radius * scale, y: height / 2 + y1 * radius * scale, scale }
  })
  const alpha = (index: number) => (nodes[index][6] ? presence : 1)
  context.lineWidth = 1
  for (const [from, to] of graph.edges) {
    const onPath = nodes[from][5] && nodes[to][5]
    const a = projected[from]
    const b = projected[to]
    context.globalAlpha = Math.min(alpha(from), alpha(to)) * (onPath ? 1 : 0.35)
    context.strokeStyle = onPath ? color('--leak') : color('--text-muted')
    context.lineWidth = onPath ? 2 : 1
    context.beginPath()
    context.moveTo(a.x, a.y)
    context.lineTo(b.x, b.y)
    context.stroke()
  }
  const order = nodes.map((_, i) => i).toSorted((a, b) => projected[a].scale - projected[b].scale)
  for (const i of order) {
    const { scale, x, y } = projected[i]
    const node = nodes[i]
    context.globalAlpha = alpha(i) * Math.min(1, Math.max(0.45, scale - 0.15))
    context.fillStyle = node[5] ? color('--leak') : color('--ok')
    context.beginPath()
    context.arc(x, y, (node[5] ? 5 : 1.5 + Math.sqrt(node[4]) * 0.22) * scale, 0, Math.PI * 2)
    context.fill()
  }
  context.font = `600 13px ${style.fontFamily}`
  context.lineWidth = 4
  context.lineJoin = 'round'
  for (const [i, node] of nodes.entries()) {
    if (named.has(node[3])) {
      context.globalAlpha = alpha(i)
      context.strokeStyle = color('--bg')
      context.fillStyle = color('--text')
      const labelWidth = context.measureText(node[3]).width
      const labelX = Math.min(projected[i].x + 9, width - labelWidth - 4)
      context.strokeText(node[3], labelX, projected[i].y + 4)
      context.fillText(node[3], labelX, projected[i].y + 4)
    }
  }
  context.globalAlpha = 1
}

const tick = () => {
  frame = 0
  const target = removed.value ? 0 : 1
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  presence = still || Math.abs(target - presence) < 0.02 ? target : presence + (target - presence) * 0.12
  if (spinning && !drag) {
    yaw += 0.003
  }
  draw()
  if (visible && (spinning || presence !== target)) {
    request()
  }
}
const request = () => {
  frame ||= requestAnimationFrame(tick)
}
watch(removed, request)

const down = (event: PointerEvent) => {
  spinning = false
  drag = { x: event.clientX, y: event.clientY }
  canvas.value!.setPointerCapture(event.pointerId)
}
const move = (event: PointerEvent) => {
  if (drag) {
    yaw -= (event.clientX - drag.x) * 0.008
    pitch = Math.max(-1.4, Math.min(1.4, pitch + (event.clientY - drag.y) * 0.008))
    drag = { x: event.clientX, y: event.clientY }
    request()
    return
  }
  const box = canvas.value!.getBoundingClientRect()
  let best = 14
  hovered.value = ''
  for (const [i, point] of projected.entries()) {
    const distance = Math.hypot(point.x - event.clientX + box.left, point.y - event.clientY + box.top)
    if (distance < best && !(removed.value && nodes[i][6])) {
      best = distance
      hovered.value = `${nodes[i][3]}, ${nodes[i][4]} bytes`
    }
  }
}
const up = () => {
  drag = undefined
}
const key = (event: KeyboardEvent) => {
  const step = { ArrowDown: [0, 0.12], ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, -0.12] }[event.key]
  if (step) {
    event.preventDefault()
    spinning = false
    yaw += step[0]
    pitch = Math.max(-1.4, Math.min(1.4, pitch + step[1]))
    request()
  }
}

onMounted(() => {
  spinning = !matchMedia('(prefers-reduced-motion: reduce)').matches
  observer = new IntersectionObserver((entries) => {
    visible = entries.at(-1)!.isIntersecting
    if (visible) {
      request()
    }
  })
  observer.observe(canvas.value!)
  resizeObserver = new ResizeObserver(request)
  resizeObserver.observe(canvas.value!)
  themeObserver = new MutationObserver(request)
  themeObserver.observe(document.documentElement, { attributeFilter: ['class'] })
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  resizeObserver?.disconnect()
  themeObserver?.disconnect()
})
</script>

<template>
  <Fig
    title="One closed session in the heap"
    caption="Objects from a real heap snapshot of the code above. The position has no meaning. Drag or use the arrow keys to rotate."
  >
    <div class="Choice" role="group" aria-label="Listener">
      <button type="button" :aria-pressed="!removed" @click="removed = false">Listener registered</button>
      <button type="button" :aria-pressed="removed" @click="removed = true">Listener removed</button>
    </div>
    <canvas
      ref="canvas"
      class="HeapGraph"
      tabindex="0"
      role="img"
      aria-label="Graph of 225 heap objects. A path leads from Application over Emitter and a listener closure to Session. Without the listener, 221 objects are released."
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @pointerleave="hovered = ''"
      @keydown="key"
    ></canvas>
    <p class="Legend">
      <span class="Key leak">Path to the session</span>
      <span class="Key ok">Kept by the session</span>
      <span>{{ hovered }}</span>
    </p>
    <p class="Result" aria-live="polite">
      {{ removed ? '221 objects with 7,320 bytes can be collected.' : '221 objects with 7,320 bytes stay in memory.' }}
    </p>
  </Fig>
</template>
