import type { Scenario } from '../../src/types.ts'

export const packages = {
  'chart.js': '4.6.3',
  'chartjs-plugin-annotation': '3.1.0',
  'chartjs-plugin-datalabels': '2.2.0',
  'chartjs-plugin-zoom': '3.0.2',
}
export const imports = ['chart.js/auto', 'chartjs-plugin-annotation', 'chartjs-plugin-datalabels', 'chartjs-plugin-zoom']

let Chart: any
let datalabels: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ Chart } = await importPackage('chart.js/auto'))
  datalabels = (await importPackage('chartjs-plugin-datalabels')).default
  Chart.register((await importPackage('chartjs-plugin-annotation')).default, (await importPackage('chartjs-plugin-zoom')).default)
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

const createContainer = () => {
  const container = document.body.appendChild(document.createElement('div'))
  container.style.cssText = 'position:relative;width:300px;height:150px'
  const canvas = container.appendChild(document.createElement('canvas'))
  return { container, canvas }
}

const createConfig = (plugins: any, inline: readonly any[] = [], options: any = {}) => ({
  type: 'line',
  data: { labels: ['a', 'b', 'c', 'd'], datasets: [{ data: [3, 1, 4, 2] }] },
  options: { animation: false, maintainAspectRatio: false, plugins, ...options },
  plugins: inline,
})

const point = (canvas: HTMLCanvasElement, x: number, y: number) => {
  const { left, top } = canvas.getBoundingClientRect()
  return { bubbles: true, cancelable: true, clientX: left + x, clientY: top + y }
}
const mouse = (canvas: HTMLCanvasElement, type: string, x: number, y: number, target: EventTarget = canvas) =>
  target.dispatchEvent(new MouseEvent(type, point(canvas, x, y)))
const pointer = (canvas: HTMLCanvasElement, type: string, x: number, y: number, pointerId = 1, pointerType = 'mouse') =>
  canvas.dispatchEvent(new PointerEvent(type, { ...point(canvas, x, y), pointerId, pointerType, button: 0, buttons: 1 }))
const wheel = (canvas: HTMLCanvasElement, deltaY: number) =>
  canvas.dispatchEvent(new WheelEvent('wheel', { ...point(canvas, 150, 70), deltaY }))

const wheelZoom = { zoom: { zoom: { mode: 'xy', wheel: { enabled: true } } } }
const dragZoom = { zoom: { zoom: { mode: 'x', drag: { enabled: true } } } }
const pinchZoom = { zoom: { zoom: { mode: 'xy', pinch: { enabled: true } } } }
const pan = { zoom: { pan: { enabled: true, mode: 'xy' }, limits: { y: { min: 0, max: 10 } } } }

const annotations: Record<string, any> = {
  box: { type: 'box', xMin: 0, xMax: 2, yMin: 1, yMax: 3, label: { display: true, content: 'box' } },
  line: { type: 'line', yMin: 2, yMax: 2, label: { display: true, content: ['a', 'b'] } },
  label: { type: 'label', xValue: 1, yValue: 2, content: 'label', callout: { display: true } },
  point: { type: 'point', xValue: 1, yValue: 2 },
  ellipse: { type: 'ellipse', xMin: 0, xMax: 2, yMin: 1, yMax: 3 },
  polygon: { type: 'polygon', xValue: 1, yValue: 2, sides: 5 },
}

type Use = (chart: any, canvas: HTMLCanvasElement, container: HTMLElement) => unknown

export const scenarios: Record<string, Scenario> = {}

const add = (name: string, createChartConfig: () => any, use: Use = frame) => {
  scenarios[name] = {
    async run() {
      const { canvas, container } = createContainer()
      const chart = new Chart(canvas, createChartConfig())
      await use(chart, canvas, container)
      chart.destroy()
      container.remove()
    },
  }
  let chart: any
  let canvas: HTMLCanvasElement
  let container: HTMLElement
  scenarios[`long-lived-${name}`] = {
    setup() {
      ;({ canvas, container } = createContainer())
      chart = new Chart(canvas, createChartConfig())
    },
    run: () => use(chart, canvas, container),
    teardown() {
      chart.destroy()
      container.remove()
    },
  }
}

add(
  'zoom-wheel',
  () => createConfig(wheelZoom),
  async (chart, canvas) => {
    wheel(canvas, -100)
    await frame()
    if (!chart.isZoomedOrPanned()) throw new Error('Not zoomed')
    chart.resetZoom('none')
    await frame()
  },
)
add(
  'zoom-drag',
  () => createConfig(dragZoom),
  async (chart, canvas) => {
    mouse(canvas, 'mousedown', 100, 50)
    mouse(canvas, 'mousemove', 200, 80, canvas.ownerDocument)
    await frame()
    mouse(canvas, 'mouseup', 200, 80, canvas.ownerDocument)
    await frame()
    if (!chart.isZoomedOrPanned()) throw new Error('Not zoomed')
    chart.resetZoom('none')
  },
)
add(
  'zoom-drag-canceled',
  () => createConfig(dragZoom),
  async (_, canvas) => {
    mouse(canvas, 'mousedown', 100, 50)
    mouse(canvas, 'mousemove', 200, 80, canvas.ownerDocument)
    await frame()
    canvas.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await frame()
  },
)
add(
  'pan',
  () => createConfig(pan),
  async (chart, canvas) => {
    pointer(canvas, 'pointerdown', 150, 70)
    for (const x of [140, 120, 100]) pointer(canvas, 'pointermove', x, 70)
    await frame()
    pointer(canvas, 'pointerup', 100, 70)
    await frame()
    chart.resetZoom('none')
  },
)
add(
  'zoom-pinch',
  () => createConfig(pinchZoom),
  async (chart, canvas) => {
    pointer(canvas, 'pointerdown', 140, 70, 1, 'touch')
    pointer(canvas, 'pointerdown', 160, 70, 2, 'touch')
    for (const distance of [20, 40, 60]) {
      pointer(canvas, 'pointermove', 140 - distance, 70, 1, 'touch')
      pointer(canvas, 'pointermove', 160 + distance, 70, 2, 'touch')
    }
    await frame()
    pointer(canvas, 'pointerup', 80, 70, 1, 'touch')
    pointer(canvas, 'pointerup', 220, 70, 2, 'touch')
    await frame()
    chart.resetZoom('none')
  },
)
add(
  'zoom-api',
  () => createConfig(wheelZoom),
  (chart) => {
    chart.zoom(1.2, 'none')
    chart.pan({ x: 10 }, undefined, 'none')
    chart.zoomScale('x', { min: 1, max: 2 }, 'none')
    chart.resetZoom('none')
  },
)
add(
  'zoom-toggle',
  () => createConfig(wheelZoom),
  (chart) => {
    chart.options.plugins.zoom.zoom.wheel.enabled = false
    chart.options.plugins.zoom.zoom.drag.enabled = true
    chart.options.plugins.zoom.pan.enabled = true
    chart.update()
    chart.options.plugins.zoom.zoom.wheel.enabled = true
    chart.options.plugins.zoom.zoom.drag.enabled = false
    chart.options.plugins.zoom.pan.enabled = false
    chart.update()
  },
)
for (const [name, plugins, start] of [
  [
    'zoom-drag',
    dragZoom,
    (canvas: HTMLCanvasElement) => {
      mouse(canvas, 'mousedown', 100, 50)
      mouse(canvas, 'mousemove', 200, 80, canvas.ownerDocument)
    },
  ],
  [
    'pan',
    pan,
    (canvas: HTMLCanvasElement) => {
      pointer(canvas, 'pointerdown', 150, 70)
      for (const x of [140, 120, 100]) pointer(canvas, 'pointermove', x, 70)
    },
  ],
  ['zoom-wheel', wheelZoom, (canvas: HTMLCanvasElement) => wheel(canvas, -100)],
] as const) {
  scenarios[`destroy-during-${name}`] = {
    async run() {
      const { canvas, container } = createContainer()
      const chart = new Chart(canvas, createConfig(plugins))
      await frame()
      start(canvas)
      chart.destroy()
      container.remove()
    },
  }
}

for (const [name, annotation] of Object.entries(annotations)) {
  add(
    `annotation-${name}`,
    () => createConfig({ annotation: { annotations: { a: { ...annotation, enter: () => {}, leave: () => {}, click: () => {} } } } }),
    async (chart, canvas) => {
      mouse(canvas, 'mousemove', 100, 70)
      await frame()
      mouse(canvas, 'click', 100, 70)
      await frame()
      chart.options.plugins.annotation.annotations = {}
      chart.update()
      chart.options.plugins.annotation.annotations = { a: { ...annotation } }
      chart.update()
    },
  )
}
add('datalabels', () => createConfig({ datalabels: { color: 'red', anchor: 'end' } }, [datalabels]))
add(
  'datalabels-listeners',
  () => createConfig({ datalabels: { listeners: { enter: () => true, leave: () => true, click: () => true } } }, [datalabels]),
  async (chart, canvas) => {
    for (const x of [50, 100, 150, 200]) mouse(canvas, 'mousemove', x, 70)
    await frame()
    chart.data.datasets[0].data = [1, 2, 3, 4]
    chart.update()
  },
)
