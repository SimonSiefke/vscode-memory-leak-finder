<script setup lang="ts">
import { computed, ref } from 'vue'
import Fig from './Fig.vue'

const source = `const window = new EventTarget()
const recentFiles = []
let theme

class Theme {}

class RecentFile {}

class Preview {
  constructor(path) {
    this.options = { path }
    window.addEventListener('resize', () => this.layout())
    window.addEventListener('focus', () => this.refresh())
  }
  layout() {}
  refresh() {}
  dispose() {}
}

export function openAndClose(path) {
  theme ??= new Theme()
  recentFiles.push(new RecentFile())
  if (recentFiles.length > 5) recentFiles.shift()
  const preview = new Preview(path)
  preview.dispose()
}`

interface Tower {
  readonly align?: string
  readonly after: number
  readonly before: number
  readonly column: number
  readonly label?: string
  readonly line: number
  readonly name: string
}
// Counts from two heap snapshots. Lines and columns start at 0, as in the snapshot.
const towers: readonly Tower[] = [
  { after: 2, before: 2, column: 0, line: 4, name: 'Theme' },
  { after: 6, before: 6, column: 0, align: '-36%', label: 'RecentFile', line: 6, name: 'RecentFile' },
  { after: 23, before: 6, column: 13, label: 'Preview', line: 9, name: 'Preview' },
  { after: 22, before: 5, column: 38, align: '-98%', label: 'resize listener', line: 11, name: 'anonymous' },
  { after: 22, before: 5, column: 37, align: '-3%', label: 'focus listener', line: 12, name: 'anonymous' },
  { after: 1, before: 1, column: 8, line: 14, name: 'layout' },
  { after: 1, before: 1, column: 9, line: 15, name: 'refresh' },
  { after: 1, before: 1, column: 9, line: 16, name: 'dispose' },
  { after: 1, before: 1, column: 28, line: 19, name: 'openAndClose' },
]
const rows = towers.map((tower) => [`${tower.line + 1}:${tower.column + 1}`, tower.name, tower.before, tower.after])
const unit = 8

const after = ref(true)
const turn = ref(-42)
const tilt = ref(54)
let drag: { x: number; y: number } | undefined

const scene = computed(() => ({ '--tilt': `${tilt.value}deg`, '--turn': `${turn.value}deg` }))
const rotate = (x: number, y: number) => {
  turn.value = Math.max(-80, Math.min(80, turn.value + x))
  tilt.value = Math.max(0, Math.min(78, tilt.value + y))
}
const down = (event: PointerEvent) => {
  drag = { x: event.clientX, y: event.clientY }
  const element = event.currentTarget as HTMLElement
  element.setPointerCapture(event.pointerId)
}
const move = (event: PointerEvent) => {
  if (drag) {
    rotate((drag.x - event.clientX) * 0.3, (drag.y - event.clientY) * 0.3)
    drag = { x: event.clientX, y: event.clientY }
  }
}
const up = () => {
  drag = undefined
}
const key = (event: KeyboardEvent) => {
  const step = { ArrowDown: [0, -5], ArrowLeft: [5, 0], ArrowRight: [-5, 0], ArrowUp: [0, 5] }[event.key]
  if (step) {
    event.preventDefault()
    rotate(step[0], step[1])
  }
}
</script>

<template>
  <Fig
    title="Objects per source position in preview.mjs"
    caption="Counts from two real heap snapshots. One layer is one object. Drag or use the arrow keys to rotate."
    :columns="['Line and column', 'Name', 'After 5 cycles', 'After 22 cycles']"
    :rows="rows"
  >
    <div class="Choice" role="group" aria-label="Snapshot">
      <button type="button" :aria-pressed="!after" @click="after = false">First snapshot, 5 cycles</button>
      <button type="button" :aria-pressed="after" @click="after = true">Second snapshot, 22 cycles</button>
    </div>
    <div
      class="Towers"
      :class="{ after }"
      :style="scene"
      tabindex="0"
      role="img"
      aria-label="The source code of preview.mjs lies flat. A tower stands at each function and class. Between the snapshots, the towers of Preview and its two listeners grow by 17 layers each. The others keep their height."
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @keydown="key"
    >
      <div class="TowersPlane">
        <pre class="TowersCode">{{ source }}</pre>
        <div
          v-for="tower of towers"
          :key="`${tower.line}:${tower.column}`"
          class="Tower"
          :style="{
            '--line': tower.line,
            '--column': tower.column,
            '--base': `${tower.before * unit}px`,
            '--growth': `${(tower.after - tower.before) * unit}px`,
          }"
        >
          <span class="TowerShadow"></span>
          <span class="TowerBox"><i></i><i></i><i></i><i></i><i></i></span>
          <span v-if="tower.after > tower.before" class="TowerBox grown"><i></i><i></i><i></i><i></i><i></i></span>
          <span v-if="tower.label" class="TowerTop">
            <span class="TowerLabel" :style="{ '--align': tower.align }">
              {{ tower.label }} <b>{{ after ? tower.after : tower.before }}</b>
            </span>
          </span>
        </div>
      </div>
    </div>
    <p class="Legend">
      <span class="Key ok">In the first snapshot</span>
      <span class="Key leak">Added by 17 more cycles</span>
    </p>
  </Fig>
</template>
