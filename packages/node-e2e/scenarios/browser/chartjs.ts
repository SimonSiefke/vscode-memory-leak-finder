import type { Scenario } from '../../src/types.ts'

export const packages = { 'chart.js': '4.6.3' }
export const imports = ['chart.js/auto', 'chart.js/helpers']

let Chart: any
let helpers: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ Chart } = await importPackage('chart.js/auto'))
  helpers = await importPackage('chart.js/helpers')
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const frames = async (count: number) => {
  for (let i = 0; i < count; i++) await frame()
}

const createContainer = () => {
  const container = document.body.appendChild(document.createElement('div'))
  container.style.cssText = 'position:relative;width:300px;height:150px'
  const canvas = container.appendChild(document.createElement('canvas'))
  return { container, canvas }
}

const move = (canvas: HTMLCanvasElement, x: number, y: number, type = 'mousemove') => {
  const { left, top } = canvas.getBoundingClientRect()
  canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: left + x, clientY: top + y }))
}

const labels = ['a', 'b', 'c', 'd']
const values = [3, 1, 4, 2]
const points = values.map((y, x) => ({ x, y, r: 4 }))

const types: Record<string, any> = {
  line: { type: 'line', data: { labels, datasets: [{ data: values }] } },
  'line-filled': {
    type: 'line',
    data: {
      labels,
      datasets: [
        { data: values, fill: 'origin', tension: 0.4 },
        { data: [1, 2, 3, 4], fill: '-1' },
      ],
    },
  },
  bar: { type: 'bar', data: { labels, datasets: [{ data: values }, { data: values }] } },
  'bar-stacked': {
    type: 'bar',
    data: { labels, datasets: [{ data: values }, { data: values }] },
    options: { indexAxis: 'y', scales: { x: { stacked: true }, y: { stacked: true } } },
  },
  pie: { type: 'pie', data: { labels, datasets: [{ data: values }] } },
  doughnut: { type: 'doughnut', data: { labels, datasets: [{ data: values }, { data: values }] } },
  'polar-area': { type: 'polarArea', data: { labels, datasets: [{ data: values }] } },
  radar: { type: 'radar', data: { labels, datasets: [{ data: values }] } },
  scatter: { type: 'scatter', data: { datasets: [{ data: points }] } },
  bubble: { type: 'bubble', data: { datasets: [{ data: points }] } },
  mixed: {
    data: {
      labels,
      datasets: [
        { type: 'line', data: values },
        { type: 'bar', data: values },
      ],
    },
  },
  logarithmic: { type: 'line', data: { labels, datasets: [{ data: values }] }, options: { scales: { y: { type: 'logarithmic' } } } },
  'multiple-axes': {
    type: 'line',
    data: {
      labels,
      datasets: [
        { data: values, yAxisID: 'left' },
        { data: values, yAxisID: 'right' },
      ],
    },
    options: { scales: { left: { position: 'left' }, right: { position: 'right' } } },
  },
}

const createConfig = (type: string, options: any = {}) => {
  const base = types[type]
  return {
    ...base,
    data: { ...base.data, datasets: base.data.datasets.map((dataset: any) => ({ ...dataset, data: [...dataset.data] })) },
    options: { animation: false, maintainAspectRatio: false, ...base.options, ...options },
  }
}

export const scenarios: Record<string, Scenario> = {}

const once = (
  name: string,
  type: string,
  options: any,
  use: (chart: any, canvas: HTMLCanvasElement, container: HTMLElement) => unknown,
) => {
  scenarios[name] = {
    async run() {
      const { canvas, container } = createContainer()
      const chart = new Chart(canvas, createConfig(type, options))
      await use(chart, canvas, container)
      chart.destroy()
      container.remove()
    },
  }
}

for (const type of Object.keys(types)) {
  once(`${type}-destroy`, type, {}, async (_, canvas) => {
    move(canvas, 100, 80)
    await frame()
  })
}

for (const type of ['line', 'bar', 'pie', 'radar']) {
  once(`${type}-destroy-during-animation`, type, { animation: { duration: 100_000 } }, () => frames(2))
  once(
    `${type}-destroy-after-animation`,
    type,
    {},
    (chart) =>
      new Promise((resolve) => {
        chart.options.animation = { duration: 20, onComplete: resolve }
        chart.data.datasets[0].data.reverse()
        chart.update()
      }),
  )
}

once('destroy-in-same-task', 'line', { animation: { duration: 100_000 } }, () => {})
once('destroy-after-canvas-removed', 'line', {}, async (_, canvas) => {
  canvas.remove()
  await frames(2)
})
once('destroy-after-container-removed', 'line', {}, async (_, __, container) => {
  container.remove()
  await frames(2)
})
once('destroy-after-canvas-moved', 'line', {}, async (_, canvas) => {
  await frame()
  const other = document.body.appendChild(document.createElement('div'))
  other.append(canvas)
  await frames(2)
  other.remove()
})
once('destroy-twice', 'line', {}, (chart) => chart.destroy())
once('container-resized', 'line', {}, async (_, __, container) => {
  await frame()
  container.style.width = '400px'
  await frames(3)
})
once('container-resized-with-delay', 'line', { resizeDelay: 100_000 }, async (_, __, container) => {
  await frame()
  container.style.width = '400px'
  await frames(3)
})
once('container-hidden', 'line', {}, async (_, __, container) => {
  await frame()
  container.style.display = 'none'
  await frames(3)
})
once('not-responsive', 'line', { responsive: false }, (chart) => chart.resize(200, 100))
once('window-resize-event', 'line', {}, () => dispatchEvent(new Event('resize')))
once('tooltip', 'line', { interaction: { mode: 'index', intersect: false } }, async (chart, canvas) => {
  move(canvas, 150, 80)
  await frame()
  if (!chart.tooltip.getActiveElements().length) throw new Error('No tooltip')
})
once(
  'tooltip-external',
  'line',
  { interaction: { mode: 'nearest', intersect: false }, plugins: { tooltip: { enabled: false, external: () => {} } } },
  async (_, canvas) => {
    move(canvas, 150, 80)
    await frame()
    move(canvas, 0, 0, 'mouseout')
    await frame()
  },
)
once('legend-click', 'line', {}, async (chart, canvas) => {
  const { left, top } = chart.legend.legendHitBoxes[0]
  move(canvas, left + 2, top + 2, 'click')
  await frame()
  if (chart.isDatasetVisible(0)) throw new Error('The legend was not clicked')
})
once('title-subtitle', 'bar', { plugins: { title: { display: true, text: 'a' }, subtitle: { display: true, text: 'b' } } }, () => {})
once('decimation', 'line', { parsing: false, scales: { x: { type: 'linear' } }, plugins: { decimation: { enabled: true } } }, (chart) => {
  chart.data.datasets[0].data = Array.from({ length: 2000 }, (_, x) => ({ x, y: x % 7 }))
  chart.update()
})
once('array-listeners', 'line', { onHover: () => {}, onClick: () => {} }, async (_, canvas) => {
  move(canvas, 100, 80)
  move(canvas, 100, 80, 'click')
  await frame()
})
once('events-disabled', 'line', { events: [] }, () => {})
once('gradient-options', 'line', {}, (chart) => {
  const gradient = chart.ctx.createLinearGradient(0, 0, 0, 100)
  gradient.addColorStop(0, 'red')
  chart.data.datasets[0].backgroundColor = gradient
  chart.data.datasets[0].borderColor = (context: any) => (context.chart.chartArea ? gradient : 'red')
  chart.update()
})
once('export-image', 'line', {}, (chart) => chart.toBase64Image())
once('stop-and-reset', 'line', { animation: { duration: 100_000 } }, async (chart) => {
  await frame()
  chart.stop()
  chart.reset()
  chart.render()
})
once('looping-animation', 'line', { animations: { tension: { duration: 1000, from: 1, to: 0, loop: true } } }, () => frames(2))

scenarios['reuse-canvas'] = (() => {
  let canvas: HTMLCanvasElement
  return {
    setup() {
      ;({ canvas } = createContainer())
    },
    async run() {
      const chart = new Chart(canvas, createConfig('line'))
      move(canvas, 100, 80)
      await frame()
      chart.destroy()
    },
  }
})()
scenarios['canvas-in-use-error'] = {
  run() {
    const { canvas, container } = createContainer()
    const chart = new Chart(canvas, createConfig('line'))
    try {
      new Chart(canvas, createConfig('line'))
      throw new Error('Expected an error')
    } catch (error: any) {
      if (!error.message.includes('already in use')) throw error
    }
    chart.destroy()
    container.remove()
  },
}
scenarios['invalid-type-error'] = {
  run() {
    const { canvas, container } = createContainer()
    let failed = false
    try {
      new Chart(canvas, { type: 'missing', data: { datasets: [{ data: [1] }] } })
    } catch {
      failed = true
    }
    if (!failed) throw new Error('Expected an error')
    Chart.getChart(canvas)?.destroy()
    container.remove()
  },
}
scenarios['offscreen-canvas'] = {
  run() {
    const canvas = new OffscreenCanvas(100, 100)
    new Chart(canvas, createConfig('line', { responsive: false })).destroy()
  },
}
scenarios['inline-plugin'] = {
  run() {
    const { canvas, container } = createContainer()
    const plugin = { id: 'inline', beforeDraw: () => {}, afterEvent: () => {}, destroy: () => {} }
    const chart = new Chart(canvas, { ...createConfig('line'), plugins: [plugin] })
    chart.destroy()
    container.remove()
  },
}
scenarios['register-unregister-plugin'] = {
  run() {
    const { canvas, container } = createContainer()
    const plugin = { id: 'registered', afterDraw: () => {}, defaults: { color: 'red' } }
    Chart.register(plugin)
    const chart = new Chart(canvas, createConfig('line'))
    chart.destroy()
    Chart.unregister(plugin)
    container.remove()
  },
}
scenarios['register-unregister-controller'] = {
  run() {
    const { canvas, container } = createContainer()
    class Custom extends Chart.registry.getController('line') {
      static id = 'custom'
    }
    Chart.register(Custom)
    const chart = new Chart(canvas, { ...createConfig('line'), type: 'custom' })
    chart.destroy()
    Chart.unregister(Custom)
    container.remove()
  },
}
scenarios['color-helpers'] = {
  run() {
    helpers.getHoverColor('rgb(1, 2, 3)')
    helpers.color('red').alpha(0.5).rgbString()
  },
}

const longLived = (
  name: string,
  type: string,
  options: any,
  use: (chart: any, canvas: HTMLCanvasElement, container: HTMLElement) => unknown,
) => {
  let chart: any
  let canvas: HTMLCanvasElement
  let container: HTMLElement
  scenarios[`long-lived-${name}`] = {
    async setup() {
      ;({ canvas, container } = createContainer())
      chart = new Chart(canvas, createConfig(type, options))
      await frame()
    },
    run: () => use(chart, canvas, container),
    teardown() {
      chart.destroy()
      container.remove()
    },
  }
}

for (const type of ['line', 'bar', 'pie', 'radar', 'scatter']) {
  longLived(`${type}-replace-data`, type, {}, (chart) => {
    chart.data = createConfig(type).data
    chart.update()
  })
  longLived(`${type}-push-shift-data`, type, {}, (chart) => {
    for (const { data } of chart.data.datasets) data.push(data.shift())
    chart.update()
  })
  longLived(`${type}-update-animated`, type, { animation: { duration: 100_000 } }, async (chart) => {
    chart.data.datasets[0].data = [...chart.data.datasets[0].data].reverse()
    chart.update()
    await frame()
  })
}
longLived('add-remove-dataset', 'line', {}, (chart) => {
  chart.data.datasets.push({ data: [1, 2, 3, 4], label: 'b' })
  chart.update()
  chart.data.datasets.pop()
  chart.update()
})
longLived('change-options', 'line', {}, (chart) => {
  chart.options = { animation: false, scales: { y: { min: 0, ticks: { callback: (value: any) => `${value}` } } } }
  chart.update()
  chart.options.plugins.legend = { display: false }
  chart.update()
})
longLived('change-type', 'line', {}, (chart) => {
  chart.config.type = 'bar'
  chart.update()
  chart.config.type = 'line'
  chart.update()
})
longLived('add-remove-scale', 'line', {}, (chart) => {
  chart.options.scales.extra = { type: 'linear', position: 'right' }
  chart.update()
  delete chart.options.scales.extra
  chart.update()
})
longLived('toggle-dataset-visibility', 'line', { animation: { duration: 10 } }, async (chart) => {
  chart.hide(0)
  await frames(2)
  chart.show(0)
  await frames(2)
})
longLived('toggle-data-visibility', 'pie', {}, (chart) => {
  chart.toggleDataVisibility(1)
  chart.update()
  chart.toggleDataVisibility(1)
  chart.update()
})
longLived('hover', 'line', { interaction: { mode: 'index', intersect: false } }, async (_, canvas) => {
  move(canvas, 100, 80)
  await frame()
  move(canvas, 200, 80)
  await frame()
  move(canvas, 0, 0, 'mouseout')
  await frame()
})
longLived('set-active-elements', 'line', {}, (chart) => {
  chart.setActiveElements([{ datasetIndex: 0, index: 1 }])
  chart.tooltip.setActiveElements([{ datasetIndex: 0, index: 1 }], { x: 1, y: 1 })
  chart.update()
  chart.setActiveElements([])
  chart.tooltip.setActiveElements([], { x: 1, y: 1 })
  chart.update()
})
longLived('resize', 'line', {}, async (_, __, container) => {
  container.style.width = '400px'
  await frames(2)
  container.style.width = '300px'
  await frames(2)
})
longLived('detach-attach', 'line', {}, async (_, __, container) => {
  container.remove()
  await frames(2)
  document.body.append(container)
  await frames(2)
})
longLived('toggle-responsive', 'line', {}, (chart) => {
  chart.options.responsive = false
  chart.update()
  chart.options.responsive = true
  chart.update()
})
longLived('toggle-events', 'line', {}, (chart) => {
  chart.options.events = ['click']
  chart.update()
  chart.options.events = ['mousemove', 'mouseout']
  chart.update()
})
longLived('change-plugins', 'line', {}, (chart) => {
  chart.config._config.plugins = [{ id: 'temporary', afterDraw: () => {} }]
  chart.update()
  chart.config._config.plugins = []
  chart.update()
})
longLived('device-pixel-ratio', 'line', {}, (chart) => {
  chart.options.devicePixelRatio = 2
  chart.resize()
  chart.options.devicePixelRatio = 1
  chart.resize()
})
longLived('update-modes', 'line', { transitions: { zoom: { animation: { duration: 10 } } } }, async (chart) => {
  for (const mode of ['none', 'resize', 'active', 'zoom', 'reset', 'hide', 'show']) chart.update(mode)
  await frame()
})
