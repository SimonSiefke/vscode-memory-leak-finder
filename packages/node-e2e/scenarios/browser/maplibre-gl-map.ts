import type { Scenario } from '../../src/types.ts'
import {
  createBitmap,
  createContainer,
  createMap,
  createStyle,
  emptyStyle,
  idle,
  layers,
  maplibre,
  once,
  pending,
  polygon,
  sources,
} from './shared/maplibre.ts'

export { imports, load, packages } from './shared/maplibre.ts'

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

const mouse = (target: Element, type: string, x: number, y: number, extra: any = {}) => {
  const { left, top } = target.getBoundingClientRect()
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: left + x, clientY: top + y, ...extra }))
}

export const scenarios: Record<string, Scenario> = {}

interface Options {
  readonly allowErrors?: boolean
  readonly map?: any
  readonly prepare?: (map: any) => unknown
}

// Creates and removes a whole map per cycle.
const add = (name: string, use: (map: any, container: HTMLElement) => unknown, { allowErrors, map: mapOptions, prepare }: Options = {}) => {
  scenarios[name] = {
    async run() {
      const { container, errors, map } = createMap(typeof mapOptions === 'function' ? mapOptions() : mapOptions)
      prepare?.(map)
      await use(map, container)
      map.remove()
      container.remove()
      if (!allowErrors && errors.length) throw errors[0]
      if (allowErrors && !errors.length) throw new Error('Expected an error')
    },
  }
}

for (const layer of Object.keys(layers)) add(`${layer}-remove`, (map) => once(map, 'idle'), { map: () => ({ style: createStyle(layer) }) })

add('remove-in-same-task', () => {})
add('remove-before-load', frame)
add('remove-after-load', (map) => once(map, 'load'))
add('remove-in-load-listener', (map) => new Promise<void>((resolve) => map.on('load', () => resolve())))
add('remove-without-style', () => {}, { map: { style: undefined } })
add('remove-after-container', async (map, container) => {
  await once(map, 'idle')
  container.remove()
  await frame()
})
add('remove-during-fly', async (map) => {
  await once(map, 'load')
  map.flyTo({ center: [50, 50], zoom: 4, duration: 100_000, essential: true })
  await frame()
})
add('remove-during-ease', async (map) => {
  await once(map, 'load')
  map.easeTo({ bearing: 90, pitch: 40, duration: 100_000 })
  await frame()
})
add('remove-during-drag', async (map) => {
  await once(map, 'load')
  mouse(map.getCanvas(), 'mousedown', 60, 60)
  mouse(map.getCanvas(), 'mousemove', 80, 60, { buttons: 1 })
  await frame()
  mouse(map.getCanvas(), 'mousemove', 90, 60, { buttons: 1 })
  await frame()
})
add('remove-during-box-zoom', async (map) => {
  await once(map, 'load')
  mouse(map.getCanvas(), 'mousedown', 20, 20, { shiftKey: true })
  mouse(map.getCanvas(), 'mousemove', 80, 80, { shiftKey: true, buttons: 1 })
  await frame()
})
add('remove-during-wheel-zoom', async (map) => {
  await once(map, 'load')
  for (let i = 0; i < 3; i++) {
    map.getCanvas().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100 }))
    await frame()
  }
})

for (const type of ['raster', 'dem', 'vector'] as const) {
  const layer = { raster: 'raster', dem: 'hillshade', vector: 'vector-fill' }[type]
  const pendingStyle = () => createStyle(layer, { sources: { [type]: { ...sources[type], tiles: ['pending://{z}/{x}/{y}'] } } })
  add(
    `remove-while-${type}-tiles-load`,
    async () => {
      const { started } = pending
      while (pending.started === started) await frame()
    },
    { map: () => ({ style: pendingStyle() }) },
  )
  add(`${type}-tiles-fail`, (map) => once(map, 'error'), {
    allowErrors: true,
    map: () => ({ style: createStyle(layer, { sources: { [type]: { ...sources[type], tiles: ['failing://{z}/{x}/{y}'] } } }) }),
  })
  add(`${type}-tiles-not-found`, (map) => once(map, 'data'), {
    map: () => ({ style: createStyle(layer, { sources: { [type]: { ...sources[type], tiles: [`${location.origin}/{z}/{x}/{y}`] } } }) }),
  })
}
add('remove-while-geojson-loads', async () => {}, {
  map: () => ({ style: createStyle('fill', { sources: { polygons: { type: 'geojson', data: 'pending://data' } } }) }),
})
add('geojson-fails', (map) => once(map, 'error'), {
  allowErrors: true,
  map: () => ({ style: createStyle('fill', { sources: { polygons: { type: 'geojson', data: 'failing://data' } } }) }),
})
add('remove-while-style-loads', frame, { map: { style: 'pending://style' } })
add('style-fails', (map) => once(map, 'error'), { allowErrors: true, map: { style: 'failing://style' } })
add('style-invalid', (map) => once(map, 'error'), {
  allowErrors: true,
  map: { style: { version: 8, sources: {}, layers: [{ id: 'a', type: 'missing' }] } },
})
add('remove-while-glyphs-load', frame, { map: () => ({ style: createStyle('symbol', { glyphs: 'pending://{fontstack}/{range}' }) }) })
add('glyphs-local', (map) => once(map, 'idle'), {
  map() {
    const { glyphs, ...style } = createStyle('symbol')
    return { style }
  },
})
add('sprite', (map) => once(map, 'idle'), { map: { style: { ...emptyStyle, sprite: 'sprite://sprite' } } })
add('remove-while-sprite-loads', frame, { map: { style: { ...emptyStyle, sprite: 'pending://sprite' } } })
add('remove-while-tilejson-loads', frame, { map: { style: { ...emptyStyle, sources: { a: { type: 'raster', url: 'pending://tiles' } } } } })

add('globe', (map) => once(map, 'idle'), { map: () => ({ style: createStyle('raster', { projection: { type: 'globe' } }) }) })
add('globe-sky-light', (map) => once(map, 'idle'), {
  map: () => ({
    style: createStyle('fill-extrusion', { projection: { type: 'globe' }, sky: { 'atmosphere-blend': 0.8 }, light: { anchor: 'map' } }),
  }),
})
add('terrain', (map) => once(map, 'idle'), {
  map: () => ({
    pitch: 40,
    style: createStyle('raster', { sources: { raster: sources.raster, dem: sources.dem }, terrain: { source: 'dem' } }),
  }),
})

const controls: Record<string, () => any> = {
  navigation: () => new maplibre.NavigationControl({ visualizePitch: true }),
  geolocate: () => new maplibre.GeolocateControl({ trackUserLocation: true, showUserHeading: true }),
  attribution: () => new maplibre.AttributionControl({ compact: true, customAttribution: 'a' }),
  logo: () => new maplibre.LogoControl(),
  scale: () => new maplibre.ScaleControl(),
  fullscreen: () => new maplibre.FullscreenControl(),
  terrain: () => new maplibre.TerrainControl({ source: 'dem' }),
  globe: () => new maplibre.GlobeControl(),
}
for (const [name, create] of Object.entries(controls)) {
  add(
    `control-${name}`,
    async (map) => {
      map.addControl(create())
      await once(map, 'idle')
    },
    { map: () => ({ style: createStyle('hillshade') }) },
  )
}

add('marker-left-on-map', async (map) => {
  const marker = new maplibre.Marker({ draggable: true }).setLngLat([0, 0]).setPopup(new maplibre.Popup().setText('a')).addTo(map)
  marker.togglePopup()
  await once(map, 'idle')
})
add('popup-left-on-map', async (map) => {
  new maplibre.Popup().setLngLat([0, 0]).setHTML('<b>a</b>').addTo(map)
  await once(map, 'idle')
})
add('popup-tracking-pointer', async (map) => {
  new maplibre.Popup().trackPointer().setText('a').addTo(map)
  mouse(map.getCanvas(), 'mousemove', 50, 50)
  await once(map, 'idle')
})
add('custom-layer', async (map) => {
  await once(map, 'load')
  map.addLayer({ id: 'custom', type: 'custom', onAdd: () => {}, onRemove: () => {}, render: () => {} })
  await idle(map)
})
add('custom-image', async (map) => {
  await once(map, 'load')
  map.addImage('dot', { width: 8, height: 8, data: new Uint8Array(256), onAdd: () => {}, onRemove: () => {}, render: () => false })
  map.addImage('bitmap', await createBitmap('blue', 16))
  map.addSource('points', sources.points)
  map.addLayer({ id: 'icons', type: 'symbol', source: 'points', layout: { 'icon-image': 'dot' } })
  await idle(map)
})
add('missing-image-listener', (map) => once(map, 'styleimagemissing'), {
  map: () => ({
    style: createStyle('symbol', { layers: [{ id: 'a', type: 'symbol', source: 'points', layout: { 'icon-image': 'missing' } }] }),
  }),
})
add('canvas-source', async (map) => {
  await once(map, 'load')
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 16
  canvas.getContext('2d')!.fillRect(0, 0, 8, 8)
  const coordinates = [
    [-20, 20],
    [20, 20],
    [20, -20],
    [-20, -20],
  ]
  map.addSource('canvas', { type: 'canvas', canvas, animate: true, coordinates })
  map.addLayer({ id: 'canvas', type: 'raster', source: 'canvas' })
  await frame()
  await frame()
})
add('image-source', async (map) => {
  await once(map, 'load')
  const coordinates = [
    [-20, 20],
    [20, 20],
    [20, -20],
    [-20, -20],
  ]
  map.addSource('image', { type: 'image', url: 'raster://image', coordinates })
  map.addLayer({ id: 'image', type: 'raster', source: 'image' })
  await idle(map)
})
add(
  'listeners-left',
  async (map) => {
    for (const type of ['click', 'mouseenter', 'mouseleave', 'mousemove', 'touchstart']) map.on(type, 'fill', () => {})
    map.on('moveend', () => {})
    await once(map, 'idle')
    mouse(map.getCanvas(), 'mousemove', 60, 60)
    mouse(map.getCanvas(), 'click', 60, 60)
  },
  { map: () => ({ style: createStyle('fill') }) },
)
add('hash', (map) => once(map, 'load'), { map: { hash: true } })
add('cooperative-gestures', (map) => once(map, 'load'), { map: { cooperativeGestures: true } })
add('max-bounds', (map) => once(map, 'load'), {
  map: {
    maxBounds: [
      [-50, -50],
      [50, 50],
    ],
  },
})
add('no-interaction', (map) => once(map, 'load'), { map: { interactive: false } })
add('transform-request', (map) => once(map, 'idle'), {
  map: () => ({ style: createStyle('raster'), transformRequest: async (url: string) => ({ url }) }),
})
add('container-resize', async (map, container) => {
  await once(map, 'load')
  container.style.width = '200px'
  await once(map, 'resize')
})
add('context-lost', async (map) => {
  await once(map, 'load')
  const lost = once(map, 'webglcontextlost')
  map.painter.context.gl.getExtension('WEBGL_lose_context').loseContext()
  await lost
})
add(
  'context-restored',
  async (map) => {
    await once(map, 'load')
    const extension = map.painter.context.gl.getExtension('WEBGL_lose_context')
    const lost = once(map, 'webglcontextlost')
    extension.loseContext()
    await lost
    // the context can only be restored once the event has been dispatched completely
    await frame()
    const restored = once(map, 'webglcontextrestored')
    extension.restoreContext()
    await restored
    await once(map, 'idle')
  },
  { map: () => ({ style: createStyle('fill') }) },
)
add('set-style-then-remove', async (map) => {
  await once(map, 'load')
  map.setStyle(createStyle('circle'), { diff: false })
})
add(
  'query-features',
  async (map) => {
    await once(map, 'idle')
    if (!map.queryRenderedFeatures().length) throw new Error('No features')
    map.querySourceFeatures('polygons')
  },
  { map: () => ({ style: createStyle('fill') }) },
)

scenarios['invalid-container'] = {
  run() {
    try {
      new maplibre.Map({ container: 'missing', style: emptyStyle })
    } catch {
      return
    }
    throw new Error('Expected an error')
  },
}
scenarios['reuse-container'] = (() => {
  let container: HTMLElement
  return {
    setup() {
      container = createContainer()
    },
    async run() {
      const map = new maplibre.Map({ container, style: createStyle('fill'), fadeDuration: 0 })
      await once(map, 'idle')
      map.remove()
    },
  }
})()
scenarios['two-maps'] = {
  async run() {
    const maps = [createMap(), createMap({ style: createStyle('fill') })]
    await Promise.all(maps.map(({ map }) => once(map, 'idle')))
    maps[0].map.on('move', () => maps[1].map.jumpTo({ center: maps[0].map.getCenter() }))
    maps[0].map.jumpTo({ center: [10, 10] })
    for (const { container, map } of maps) {
      map.remove()
      container.remove()
    }
  },
}
scenarios['prewarmed-workers'] = {
  async run() {
    maplibre.prewarm()
    const { container, map } = createMap({ style: createStyle('fill') })
    await once(map, 'idle')
    map.remove()
    container.remove()
    maplibre.clearPrewarmedResources()
  },
}
// The workers stay alive because of the other map.
scenarios['beside-long-lived-map'] = (() => {
  let main: ReturnType<typeof createMap>
  return {
    async setup() {
      main = createMap()
      await once(main.map, 'load')
    },
    async run() {
      const { container, map } = createMap({ style: createStyle('vector-symbol') })
      await once(map, 'idle')
      map.remove()
      container.remove()
    },
    teardown() {
      main.map.remove()
      main.container.remove()
    },
  }
})()
scenarios['add-remove-protocol'] = {
  async run() {
    maplibre.addProtocol('temporary', async () => ({ data: { type: 'FeatureCollection', features: [polygon()] } }))
    const { container, map } = createMap({
      style: createStyle('fill', { sources: { polygons: { type: 'geojson', data: 'temporary://data' } } }),
    })
    await once(map, 'idle')
    map.remove()
    container.remove()
    maplibre.removeProtocol('temporary')
  },
}
