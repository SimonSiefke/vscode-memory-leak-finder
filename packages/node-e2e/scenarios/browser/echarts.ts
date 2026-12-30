import type { Scenario } from '../../src/types.ts'

export const packages = { echarts: '6.1.0' }

let echarts: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  echarts = await importPackage('echarts')
  echarts.registerMap('land', geoJson)
  echarts.registerMap('seats', { svg })
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const frames = async (count: number) => {
  for (let i = 0; i < count; i++) await frame()
}

const square = (name: string, x: number) => ({
  type: 'Feature',
  properties: { name },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [x, 0],
        [x + 10, 0],
        [x + 10, 10],
        [x, 10],
        [x, 0],
      ],
    ],
  },
})
const geoJson = { type: 'FeatureCollection', features: [square('a', 0), square('b', 10)] }
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><rect name="a" width="9" height="9"/><circle name="b" cx="15" cy="5" r="4"/></svg>'

const category = ['a', 'b', 'c', 'd']
const values = [3, 1, 4, 2]
const named = category.map((name, index) => ({ name, value: values[index] }))
const pairs = values.map((value, index) => [index, value])
const grid = { xAxis: { type: 'category', data: category }, yAxis: {} }
const tree = {
  name: 'root',
  children: [
    { name: 'a', value: 1, children: [{ name: 'c', value: 1 }] },
    { name: 'b', value: 2 },
  ],
}
const links = [
  { source: 'a', target: 'b', value: 1 },
  { source: 'b', target: 'c', value: 2 },
]

const options: Record<string, any> = {
  line: { ...grid, series: [{ type: 'line', data: values }] },
  'line-area-smooth': {
    ...grid,
    series: [
      { type: 'line', data: values, areaStyle: {}, smooth: true, stack: 'a', label: { show: true }, endLabel: { show: true } },
      { type: 'line', data: values, areaStyle: {}, step: 'middle', stack: 'a' },
    ],
  },
  bar: { ...grid, series: [{ type: 'bar', data: values, label: { show: true }, showBackground: true }] },
  'bar-race': { xAxis: {}, yAxis: { type: 'category', data: category }, series: [{ type: 'bar', data: values, realtimeSort: true }] },
  pie: { series: [{ type: 'pie', radius: ['20%', '60%'], data: named }] },
  scatter: { xAxis: {}, yAxis: {}, series: [{ type: 'scatter', data: pairs }] },
  'scatter-large': { xAxis: {}, yAxis: {}, series: [{ type: 'scatter', large: true, largeThreshold: 2, data: pairs }] },
  'effect-scatter': { xAxis: {}, yAxis: {}, series: [{ type: 'effectScatter', data: pairs }] },
  radar: { radar: { indicator: category.map((name) => ({ name, max: 5 })) }, series: [{ type: 'radar', data: [{ value: values }] }] },
  tree: { series: [{ type: 'tree', data: [tree] }] },
  treemap: { series: [{ type: 'treemap', data: tree.children }] },
  sunburst: { series: [{ type: 'sunburst', data: tree.children }] },
  boxplot: { ...grid, series: [{ type: 'boxplot', data: category.map(() => [1, 2, 3, 4, 5]) }] },
  candlestick: { ...grid, series: [{ type: 'candlestick', data: category.map(() => [2, 3, 1, 4]) }] },
  heatmap: {
    ...grid,
    yAxis: { type: 'category', data: category },
    visualMap: { min: 0, max: 3 },
    series: [{ type: 'heatmap', data: values.map((_, index) => [index, index, index]) }],
  },
  map: { series: [{ type: 'map', map: 'land', roam: true, data: named.slice(0, 2) }] },
  'map-svg': { series: [{ type: 'map', map: 'seats', roam: true, data: named.slice(0, 2) }] },
  geo: {
    geo: { map: 'land', roam: true },
    series: [{ type: 'scatter', coordinateSystem: 'geo', data: [[5, 5, 1]] }],
  },
  parallel: {
    parallelAxis: [0, 1, 2].map((dim) => ({ dim, name: `${dim}` })),
    series: [
      {
        type: 'parallel',
        data: [
          [1, 2, 3],
          [3, 2, 1],
        ],
      },
    ],
  },
  lines: {
    geo: { map: 'land' },
    series: [
      {
        type: 'lines',
        effect: { show: true },
        data: [
          {
            coords: [
              [1, 1],
              [15, 9],
            ],
          },
        ],
      },
    ],
  },
  graph: { series: [{ type: 'graph', layout: 'none', roam: true, data: named.map((node, x) => ({ ...node, x, y: x })), links }] },
  'graph-force': { series: [{ type: 'graph', layout: 'force', roam: true, draggable: true, data: named, links }] },
  sankey: { series: [{ type: 'sankey', data: named, links }] },
  chord: { series: [{ type: 'chord', data: named, links }] },
  funnel: { series: [{ type: 'funnel', data: named }] },
  gauge: { series: [{ type: 'gauge', data: [{ value: 40, name: 'a' }], detail: { valueAnimation: true } }] },
  'pictorial-bar': { ...grid, series: [{ type: 'pictorialBar', symbol: 'circle', symbolRepeat: true, data: values }] },
  'theme-river': {
    singleAxis: { type: 'value', min: 0, max: 4 },
    series: [{ type: 'themeRiver', data: values.flatMap((value, x) => ['s', 't'].map((name) => [x, value, name])) }],
  },
  custom: {
    ...grid,
    series: [
      {
        type: 'custom',
        data: values,
        renderItem: (_: any, api: any) => ({
          type: 'circle',
          shape: { cx: api.coord([api.value(0), api.value(1)])[0], cy: 50, r: 5 },
          style: { fill: 'red' },
        }),
      },
    ],
  },
  polar: {
    polar: {},
    angleAxis: { type: 'category', data: category },
    radiusAxis: {},
    series: [{ type: 'bar', coordinateSystem: 'polar', data: values }],
  },
  calendar: {
    calendar: { range: '2026-01' },
    visualMap: { min: 0, max: 5, type: 'piecewise' },
    series: [
      {
        type: 'heatmap',
        coordinateSystem: 'calendar',
        data: [
          ['2026-01-01', 1],
          ['2026-01-02', 2],
        ],
      },
    ],
  },
  matrix: {
    matrix: { x: { data: category }, y: { data: category } },
    series: [{ type: 'scatter', coordinateSystem: 'matrix', data: [['a', 'b', 1]] }],
  },
  'mark-components': {
    ...grid,
    series: [
      {
        type: 'line',
        data: values,
        markPoint: { data: [{ type: 'max' }] },
        markLine: { data: [{ type: 'average' }] },
        markArea: { data: [[{ xAxis: 'a' }, { xAxis: 'b' }]] },
      },
    ],
  },
  'data-zoom': { ...grid, dataZoom: [{ type: 'inside' }, { type: 'slider' }], series: [{ type: 'line', data: values }] },
  'legend-scroll': { legend: { type: 'scroll' }, series: [{ type: 'pie', data: named }] },
  toolbox: {
    ...grid,
    toolbox: { feature: { dataZoom: {}, dataView: {}, magicType: { type: ['line', 'bar'] }, restore: {}, saveAsImage: {}, brush: {} } },
    brush: {},
    series: [{ type: 'bar', data: values }],
  },
  timeline: {
    baseOption: { ...grid, timeline: { data: ['1', '2'], autoPlay: true, playInterval: 100_000 }, series: [{ type: 'bar' }] },
    options: [{ series: [{ data: values }] }, { series: [{ data: [1, 2, 3, 4] }] }],
  },
  graphic: {
    graphic: [
      {
        type: 'rect',
        draggable: true,
        shape: { width: 20, height: 20 },
        keyframeAnimation: { duration: 1000, loop: true, keyframes: [{ percent: 1, x: 100 }] },
      },
    ],
  },
  'dataset-transform': {
    ...grid,
    dataset: [
      { source: [['name', 'value'], ...category.map((name, index) => [name, values[index]])] },
      {
        transform: [
          { type: 'filter', config: { dimension: 'value', '>': 1 } },
          { type: 'sort', config: { dimension: 'value', order: 'asc' } },
        ],
      },
    ],
    xAxis: { type: 'category' },
    series: [{ type: 'bar', datasetIndex: 1, encode: { x: 'name', y: 'value' } }],
  },
  aria: { ...grid, aria: { enabled: true, decal: { show: true } }, series: [{ type: 'bar', data: values }] },
  'title-gradient': {
    ...grid,
    title: { text: 'title', subtext: 'subtitle' },
    series: [
      {
        type: 'bar',
        data: values,
        itemStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'red' },
              { offset: 1, color: 'blue' },
            ],
          },
        },
      },
    ],
  },
  'universal-transition': { ...grid, series: [{ type: 'bar', id: 'a', data: values, universalTransition: true }] },
}

const createContainer = () => {
  const container = document.body.appendChild(document.createElement('div'))
  container.style.cssText = 'width:300px;height:200px'
  return container
}

const mouse = (chart: any, type: string, x: number, y: number, target?: EventTarget) => {
  const root = chart.getZr().painter.getViewportRoot()
  const { left, top } = root.getBoundingClientRect()
  const Event = type.startsWith('pointer') ? PointerEvent : MouseEvent
  ;(target ?? root).dispatchEvent(new Event(type, { bubbles: true, cancelable: true, clientX: left + x, clientY: top + y }))
}
const wheel = (chart: any, deltaY: number) => {
  const root = chart.getZr().painter.getViewportRoot()
  const { left, top } = root.getBoundingClientRect()
  root.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: left + 150, clientY: top + 100, deltaY }))
}

export const scenarios: Record<string, Scenario> = {}

type Use = (chart: any, container: HTMLElement) => unknown

const once = (name: string, option: any, use: Use = () => {}, theme?: any, init?: any) => {
  scenarios[name] = {
    async run() {
      const container = createContainer()
      const chart = echarts.init(container, theme, init)
      chart.setOption(option)
      await use(chart, container)
      chart.dispose()
      container.remove()
    },
  }
}
const longLived = (name: string, option: any, use: Use, init?: any) => {
  let chart: any
  let container: HTMLElement
  scenarios[`long-lived-${name}`] = {
    async setup() {
      container = createContainer()
      chart = echarts.init(container, undefined, init)
      chart.setOption(option)
      await frame()
    },
    run: () => use(chart, container),
    teardown() {
      chart.dispose()
      container.remove()
    },
  }
}

const hover: Use = async (chart) => {
  mouse(chart, 'pointermove', 150, 100)
  await frame()
  chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: 1 })
  chart.dispatchAction({ type: 'select', seriesIndex: 0, dataIndex: 1 })
  await frame()
}

for (const [name, option] of Object.entries(options)) {
  const interactive = { tooltip: { trigger: name === 'line' ? 'axis' : 'item' }, legend: {}, ...option }
  once(`${name}-dispose`, interactive, hover)
  longLived(`${name}-replace-option`, { ...interactive, animation: false }, async (chart) => {
    chart.setOption({ ...interactive, animation: false }, { notMerge: true })
    await frame()
  })
}

for (const [name, option] of Object.entries({ line: options.line, pie: options.pie, map: options.map, toolbox: options.toolbox })) {
  once(`${name}-svg-dispose`, { tooltip: {}, ...option }, hover, undefined, { renderer: 'svg' })
  longLived(
    `${name}-svg-replace-option`,
    { ...option, animation: false },
    (chart) => chart.setOption({ ...option, animation: false }, true),
    {
      renderer: 'svg',
    },
  )
}

once('dispose-in-same-task', options.line)
once('dispose-by-element', options.line, (_, container) => echarts.dispose(container))
once('dispose-after-container-removed', options.line, async (_, container) => {
  container.remove()
  await frames(2)
})
once('dispose-after-container-hidden', options.line, async (chart, container) => {
  container.style.display = 'none'
  chart.resize()
  await frames(2)
})
once('dispose-after-resize', options.line, async (chart, container) => {
  container.style.width = '400px'
  chart.resize({ animation: { duration: 100_000 } })
  await frame()
})
once('dispose-lazy-update', {}, (chart) => chart.setOption(options.line, { lazyUpdate: true }))
once('dispose-while-loading', options.line, async (chart) => {
  chart.showLoading()
  await frame()
})
once('dispose-after-loading', options.line, (chart) => {
  chart.showLoading()
  chart.hideLoading()
})
once('dispose-with-listeners', options.line, async (chart) => {
  chart.on('click', () => {})
  chart.on('click', 'series', () => {})
  chart.on('finished', () => {})
  chart.getZr().on('mousemove', () => {})
  mouse(chart, 'click', 100, 100)
  await frame()
})
once('dispose-dark-theme', options.line, () => {}, 'dark')
once('dispose-custom-theme', options.line, () => {}, { color: ['red'] })
once('dispose-locale', options.line, () => {}, undefined, { locale: 'ZH' })
once('dispose-dirty-rect', options.line, hover, undefined, { useDirtyRect: true })
once('dispose-export-image', { ...options.line, animation: false }, (chart) => chart.getDataURL({ pixelRatio: 2 }))
once('dispose-while-dragging', options['data-zoom'], async (chart) => {
  mouse(chart, 'pointerdown', 150, 100)
  mouse(chart, 'pointermove', 170, 100)
  await frame()
  mouse(chart, 'pointermove', 500, 100, document.body)
  await frame()
})
once('dispose-tooltip-pending', { ...options.line, tooltip: { trigger: 'axis', showDelay: 100_000 } }, (chart) =>
  mouse(chart, 'pointermove', 150, 100),
)
once('dispose-tooltip-hiding', { ...options.line, tooltip: { trigger: 'axis', hideDelay: 100_000 } }, async (chart) => {
  mouse(chart, 'pointermove', 150, 100)
  await frame()
  mouse(chart, 'pointerout', 0, 0)
  await frame()
})
once('dispose-tooltip-append-to-body', { ...options.line, tooltip: { trigger: 'axis', appendTo: 'body' } }, async (chart) => {
  chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 })
  await frame()
})
once(
  'dispose-tooltip-rich-text',
  { ...options.line, tooltip: { trigger: 'axis', renderMode: 'richText', alwaysShowContent: true } },
  async (chart) => {
    chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 })
    await frame()
  },
)
once(
  'dispose-tooltip-async-formatter',
  { ...options.line, tooltip: { formatter: (_: any, __: any, done: any) => (done(_, 'text'), 'loading') } },
  async (chart) => {
    chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 })
    await frame()
  },
)
once('dispose-data-view-open', options.toolbox, async (chart) => {
  await frame()
  const feature = chart._componentsViews.find((view: any) => view.type === 'toolbox')._features.get('dataView')
  feature.onclick(chart.getModel(), chart._api)
  await frame()
})
once('dispose-progressive', {
  xAxis: {},
  yAxis: {},
  series: [{ type: 'scatter', progressive: 100, progressiveThreshold: 100, data: Array.from({ length: 5000 }, (_, x) => [x, x % 7]) }],
})
once(
  'dispose-append-data',
  {
    xAxis: {},
    yAxis: {},
    series: [{ type: 'scatter', progressive: 100, large: true, data: [[1, 1]] }],
  },
  async (chart) => {
    chart.appendData({ seriesIndex: 0, data: [[2, 2]] })
    await frame()
  },
)
once('dispose-graph-dragging', options['graph-force'], async (chart) => {
  await frames(2)
  mouse(chart, 'pointerdown', 150, 100)
  mouse(chart, 'pointermove', 160, 100)
  await frame()
})
once('dispose-brush-active', { ...options.scatter, brush: { toolbox: ['rect'] } }, async (chart) => {
  chart.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: 'rect' } })
  mouse(chart, 'pointerdown', 100, 80)
  mouse(chart, 'pointermove', 180, 140)
  await frame()
})

scenarios['reuse-container'] = (() => {
  let container: HTMLElement
  return {
    setup() {
      container = createContainer()
    },
    async run() {
      const chart = echarts.init(container)
      chart.setOption({ ...options.line, tooltip: { trigger: 'axis' } })
      await hover(chart, container)
      chart.dispose()
    },
  }
})()
scenarios['connected-by-group'] = {
  async run() {
    const containers = [createContainer(), createContainer()]
    const charts = containers.map((container) => echarts.init(container))
    for (const chart of charts) {
      chart.group = 'shared'
      chart.setOption({ ...options.line, tooltip: { trigger: 'axis' }, legend: {} })
    }
    echarts.connect('shared')
    charts[0].dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 })
    await frame()
    echarts.disconnect('shared')
    for (const chart of charts) chart.dispose()
    for (const container of containers) container.remove()
  },
}
scenarios['connected-to-long-lived-chart'] = (() => {
  let main: any
  let mainContainer: HTMLElement
  return {
    setup() {
      mainContainer = createContainer()
      main = echarts.init(mainContainer)
      main.group = 'dashboard'
      main.setOption(options.line)
      echarts.connect('dashboard')
    },
    async run() {
      const container = createContainer()
      const chart = echarts.init(container)
      chart.group = 'dashboard'
      chart.setOption(options.line)
      main.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex: 1 })
      chart.dispatchAction({ type: 'downplay', seriesIndex: 0, dataIndex: 1 })
      await frame()
      chart.dispose()
      container.remove()
    },
    teardown() {
      main.dispose()
      mainContainer.remove()
    },
  }
})()
scenarios['register-same-map'] = {
  async run() {
    echarts.registerMap('replaced', { type: 'FeatureCollection', features: [square('a', 0)] })
    const container = createContainer()
    const chart = echarts.init(container)
    chart.setOption({ series: [{ type: 'map', map: 'replaced' }] })
    chart.dispose()
    container.remove()
  },
}
scenarios['register-same-svg-map'] = {
  async run() {
    echarts.registerMap('replaced-svg', { svg })
    const container = createContainer()
    const chart = echarts.init(container)
    chart.setOption({ geo: { map: 'replaced-svg' } })
    chart.dispose()
    container.remove()
  },
}
scenarios['register-same-theme'] = {
  run() {
    echarts.registerTheme('replaced', { color: ['red'] })
    const container = createContainer()
    const chart = echarts.init(container, 'replaced')
    chart.setOption(options.line)
    chart.dispose()
    container.remove()
  },
}
scenarios['server-side-svg'] = {
  run() {
    const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 300, height: 200 })
    chart.setOption(options.line)
    chart.renderToSVGString()
    chart.dispose()
  },
}

longLived('line-replace-data', options.line, async (chart) => {
  chart.setOption({ series: [{ data: [...values].reverse() }] })
  await frame()
})
longLived('line-change-categories', { ...options.line, animationDurationUpdate: 100_000 }, async (chart) => {
  chart.setOption({ xAxis: { data: ['x', 'y'] }, series: [{ data: [1, 2] }] })
  await frame()
  chart.setOption({ xAxis: { data: category }, series: [{ data: values }] })
  await frame()
})
longLived('add-remove-series', { ...options.line, animation: false }, (chart) => {
  chart.setOption(
    {
      series: [
        { type: 'line', id: 'a', data: values },
        { type: 'bar', id: 'b', data: values },
      ],
    },
    { replaceMerge: ['series'] },
  )
  chart.setOption({ series: [{ type: 'line', id: 'a', data: values }] }, { replaceMerge: ['series'] })
})
longLived('change-series-type', options.line, async (chart) => {
  chart.setOption({ series: [{ type: 'bar', data: values, universalTransition: true }] }, { replaceMerge: ['series'] })
  await frame()
  chart.setOption({ series: [{ type: 'line', data: values, universalTransition: true }] }, { replaceMerge: ['series'] })
  await frame()
})
longLived('clear', options.line, async (chart) => {
  chart.clear()
  chart.setOption(options.line)
  await frame()
})
longLived('resize', { ...options.line, animation: false }, async (chart, container) => {
  container.style.width = '400px'
  chart.resize()
  await frame()
  container.style.width = '300px'
  chart.resize()
  await frame()
})
longLived('loading', options.line, async (chart) => {
  chart.showLoading()
  await frame()
  chart.hideLoading()
  await frame()
})
longLived('set-theme', options.line, async (chart) => {
  chart.setTheme('dark')
  await frame()
  chart.setTheme('default')
  await frame()
})
longLived('tooltip-axis', { ...options.line, tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } } }, async (chart) => {
  mouse(chart, 'pointermove', 100, 100)
  await frame()
  mouse(chart, 'pointermove', 200, 100)
  await frame()
  mouse(chart, 'pointerout', 0, 0)
  await frame()
})
longLived('tooltip-toggle', { ...options.line, animation: false }, async (chart) => {
  chart.setOption({ tooltip: { show: true, trigger: 'axis' } })
  chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 })
  await frame()
  chart.dispatchAction({ type: 'hideTip' })
  chart.setOption({ tooltip: { show: false } })
  await frame()
})
longLived('data-zoom-wheel', { ...options['data-zoom'], animation: false }, async (chart) => {
  wheel(chart, -100)
  await frames(2)
  wheel(chart, 100)
  await frames(2)
})
longLived('data-zoom-restore', { ...options['data-zoom'], animation: false }, (chart) => {
  chart.dispatchAction({ type: 'dataZoom', start: 20, end: 80 })
  chart.dispatchAction({ type: 'restore' })
})
longLived('data-zoom-add-remove', { ...options.line, animation: false }, (chart) => {
  chart.setOption(
    {
      dataZoom: [
        { type: 'inside', id: 'a' },
        { type: 'slider', id: 'b' },
      ],
    },
    { replaceMerge: ['dataZoom'] },
  )
  chart.setOption({ dataZoom: [] }, { replaceMerge: ['dataZoom'] })
})
longLived('legend-toggle', { ...options.line, legend: {}, series: [{ type: 'line', name: 'a', data: values }] }, async (chart) => {
  chart.dispatchAction({ type: 'legendToggleSelect', name: 'a' })
  await frame()
  chart.dispatchAction({ type: 'legendToggleSelect', name: 'a' })
  await frame()
})
longLived('map-roam', { ...options.map, animation: false }, (chart) => {
  chart.dispatchAction({ type: 'geoRoam', componentType: 'series', seriesIndex: 0, zoom: 2, originX: 100, originY: 100 })
  chart.dispatchAction({ type: 'geoRoam', componentType: 'series', seriesIndex: 0, zoom: 0.5, originX: 100, originY: 100 })
})
longLived('treemap-drill', { ...options.treemap, animation: false }, (chart) => {
  chart.dispatchAction({ type: 'treemapRootToNode', seriesIndex: 0, targetNodeId: 'a' })
  chart.dispatchAction({ type: 'treemapRootToNode', seriesIndex: 0, targetNodeId: 'root' })
})
longLived('brush', { ...options.scatter, animation: false, brush: {} }, (chart) => {
  chart.dispatchAction({
    type: 'brush',
    areas: [
      {
        brushType: 'rect',
        range: [
          [100, 200],
          [50, 100],
        ],
        coordRange: undefined,
      },
    ],
  })
  chart.dispatchAction({ type: 'brush', areas: [] })
})
longLived('timeline-change', { ...options.timeline, animation: false }, (chart) => {
  chart.dispatchAction({ type: 'timelineChange', currentIndex: 1 })
  chart.dispatchAction({ type: 'timelineChange', currentIndex: 0 })
})
longLived('graphic-add-remove', {}, async (chart) => {
  chart.setOption({ graphic: [{ type: 'text', id: 'a', style: { text: 'a' } }] })
  await frame()
  chart.setOption({ graphic: [{ id: 'a', $action: 'remove' }] })
  await frame()
})
longLived('listeners-on-off', options.line, (chart) => {
  const listener = () => {}
  chart.on('click', 'series', listener)
  chart.getZr().on('click', listener)
  chart.off('click', listener)
  chart.getZr().off('click', listener)
})
longLived('axis-break', { ...options.line, animation: false, yAxis: { breaks: [{ start: 1, end: 2, gap: 5 }] } }, (chart) => {
  chart.dispatchAction({ type: 'expandAxisBreak', yAxisIndex: 0, breaks: [{ start: 1, end: 2 }] })
  chart.dispatchAction({ type: 'collapseAxisBreak', yAxisIndex: 0, breaks: [{ start: 1, end: 2 }] })
})
