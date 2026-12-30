import type { Scenario } from '../../src/types.ts'
import {
  createBitmap,
  createMap,
  createStyle,
  emptyStyle,
  idle,
  layers,
  maplibre,
  once,
  pending,
  pointFeatures,
  polygon,
  sources,
} from './shared/maplibre.ts'

export { imports, load, packages } from './shared/maplibre.ts'

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

const mouse = (map: any, type: string, x: number, y: number, target: Element = map.getCanvas()) => {
  const { left, top } = map.getCanvas().getBoundingClientRect()
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: left + x, clientY: top + y }))
}

// Chrome drops the oldest of more than 16 WebGL contexts, so all scenarios share one map.
let shared: Promise<any> | undefined
const getMap = () =>
  (shared ??= (async () => {
    const { errors, map } = createMap({ style: { ...emptyStyle, glyphs: 'glyphs://{fontstack}/{range}' }, pitch: 20 })
    await once(map, 'load')
    map.sharedErrors = errors
    return map
  })())

export const scenarios: Record<string, Scenario> = {}

const add = (name: string, use: (map: any) => unknown, allowErrors = false) => {
  let map: any
  scenarios[name] = {
    async setup() {
      map = await getMap()
    },
    async run() {
      await use(map)
      const [error] = map.sharedErrors.splice(0)
      if (error && !allowErrors) throw error
      if (!error && allowErrors) throw new Error('Expected an error')
    },
  }
}

const withLayer = async (map: any, name: string, use: () => unknown = () => {}) => {
  const { source } = layers[name]
  map.addSource(source, sources[source])
  map.addLayer({ id: name, ...layers[name] })
  await idle(map)
  await use()
  map.removeLayer(name)
  map.removeSource(source)
}

for (const layer of Object.keys(layers)) {
  add(`${layer}-add-remove`, async (map) => {
    await withLayer(map, layer)
    await idle(map)
  })
}

for (const layer of ['raster', 'hillshade', 'vector-fill']) {
  const { source } = layers[layer]
  add(`${layer}-remove-while-tiles-load`, async (map) => {
    const { aborted, started } = pending
    map.addSource(source, { ...sources[source], tiles: ['pending://{z}/{x}/{y}'] })
    map.addLayer({ id: layer, ...layers[layer] })
    while (pending.started === started) await frame()
    map.removeLayer(layer)
    map.removeSource(source)
    while (pending.aborted === aborted) await frame()
  })
  add(
    `${layer}-tiles-fail`,
    async (map) => {
      map.addSource(source, { ...sources[source], tiles: ['failing://{z}/{x}/{y}'] })
      map.addLayer({ id: layer, ...layers[layer] })
      await once(map, 'error')
      await idle(map)
      map.removeLayer(layer)
      map.removeSource(source)
    },
    true,
  )
  add(`${layer}-set-tiles`, (map) =>
    withLayer(map, layer, async () => {
      map.getSource(source).setTiles(sources[source].tiles)
      await idle(map)
    }),
  )
}

add('move-loads-and-drops-tiles', (map) =>
  withLayer(map, 'raster', async () => {
    for (const center of [
      [100, 40],
      [-100, -40],
      [0, 0],
    ]) {
      map.jumpTo({ center, zoom: 2 })
      await idle(map)
    }
    map.jumpTo({ center: [0, 0], zoom: 1 })
  }),
)
add('geojson-set-data', (map) =>
  withLayer(map, 'fill', async () => {
    map.getSource('polygons').setData(polygon(10))
    await idle(map)
  }),
)
add('geojson-set-data-twice-at-once', (map) =>
  withLayer(map, 'fill', async () => {
    map.getSource('polygons').setData(polygon(10))
    map.getSource('polygons').setData(polygon(20))
    await idle(map)
  }),
)
add('geojson-update-data', (map) =>
  withLayer(map, 'circle', async () => {
    map.getSource('points').updateData({ remove: [1], add: [{ ...pointFeatures(1).features[0], id: 100 }] })
    await idle(map)
  }),
)
add('geojson-remove-while-loading', async (map) => {
  map.addSource('polygons', { type: 'geojson', data: 'pending://data' })
  map.addLayer({ id: 'fill', ...layers.fill })
  await frame()
  map.removeLayer('fill')
  map.removeSource('polygons')
})
add('cluster-queries', (map) =>
  withLayer(map, 'cluster', async () => {
    const source = map.getSource('clusters')
    const [cluster] = map.querySourceFeatures('clusters', { filter: ['has', 'point_count'] })
    if (!cluster) throw new Error('No cluster')
    const id = cluster.properties.cluster_id
    await source.getClusterExpansionZoom(id)
    await source.getClusterChildren(id)
    await source.getClusterLeaves(id, 10, 0)
  }),
)
add('feature-state', (map) =>
  withLayer(map, 'fill-expression', async () => {
    map.setFeatureState({ source: 'polygons', id: 1 }, { hover: true })
    await idle(map)
    map.removeFeatureState({ source: 'polygons', id: 1 })
    await idle(map)
  }),
)
add('query-features', (map) =>
  withLayer(map, 'fill', () => {
    if (!map.queryRenderedFeatures({ layers: ['fill'] }).length) throw new Error('No features')
    map.querySourceFeatures('polygons')
  }),
)
add('change-paint-layout-filter', (map) =>
  withLayer(map, 'symbol', async () => {
    map.setPaintProperty('symbol', 'text-color', 'red', { validate: false })
    map.setLayoutProperty('symbol', 'text-size', 20)
    map.setLayoutProperty('symbol', 'visibility', 'none')
    await idle(map)
    map.setLayoutProperty('symbol', 'visibility', 'visible')
    map.setFilter('symbol', ['>', ['get', 'weight'], 3])
    map.setLayerZoomRange('symbol', 0, 10)
    map.moveLayer('symbol')
    await idle(map)
  }),
)

add('marker-add-remove', async (map) => {
  const marker = new maplibre.Marker().setLngLat([0, 0]).addTo(map)
  await idle(map)
  marker.remove()
})
add('marker-draggable-drag', async (map) => {
  const marker = new maplibre.Marker({ draggable: true }).setLngLat([0, 0]).addTo(map)
  marker.on('dragend', () => {})
  const { left, top } = map.getCanvas().getBoundingClientRect()
  const box = marker.getElement().getBoundingClientRect()
  const x = box.left + box.width / 2 - left
  const y = box.top + box.height / 2 - top
  mouse(map, 'mousedown', x, y, marker.getElement())
  mouse(map, 'mousemove', x + 20, y, marker.getElement())
  await frame()
  mouse(map, 'mouseup', x + 20, y, marker.getElement())
  marker.remove()
})
add('marker-removed-during-drag', async (map) => {
  const marker = new maplibre.Marker({ draggable: true }).setLngLat([0, 0]).addTo(map)
  const { left, top } = map.getCanvas().getBoundingClientRect()
  const box = marker.getElement().getBoundingClientRect()
  const x = box.left + box.width / 2 - left
  const y = box.top + box.height / 2 - top
  mouse(map, 'mousedown', x, y, marker.getElement())
  mouse(map, 'mousemove', x + 20, y, marker.getElement())
  await frame()
  marker.remove()
  mouse(map, 'mouseup', x + 20, y)
})
add('marker-popup', async (map) => {
  const popup = new maplibre.Popup({ focusAfterOpen: true }).setText('a')
  const marker = new maplibre.Marker().setLngLat([0, 0]).setPopup(popup).addTo(map)
  marker.togglePopup()
  await frame()
  marker.togglePopup()
  marker.togglePopup()
  marker.remove()
})
add('marker-custom-element', async (map) => {
  const marker = new maplibre.Marker({ element: document.createElement('div'), rotationAlignment: 'map', pitchAlignment: 'map' })
  marker.setLngLat([0, 0]).addTo(map)
  await idle(map)
  marker.remove()
})
add('popup-add-remove', async (map) => {
  const popup = new maplibre.Popup().setLngLat([0, 0]).setHTML('<b>a</b>').addTo(map)
  await frame()
  popup.remove()
})
add('popup-close-on-click', async (map) => {
  const popup = new maplibre.Popup({ closeOnClick: true }).setLngLat([40, 40]).setText('a').addTo(map)
  const closed = once(popup, 'close')
  mouse(map, 'click', 5, 5)
  await closed
})
add('popup-close-on-move', async (map) => {
  const popup = new maplibre.Popup({ closeOnMove: true }).setLngLat([0, 0]).setText('a').addTo(map)
  const closed = once(popup, 'close')
  map.panBy([10, 0], { duration: 0 })
  await closed
  map.jumpTo({ center: [0, 0] })
})
add('popup-tracking-pointer', async (map) => {
  const popup = new maplibre.Popup().trackPointer().setText('a').addTo(map)
  mouse(map, 'mousemove', 50, 50)
  await frame()
  popup.remove()
})

const controls: Record<string, () => any> = {
  navigation: () => new maplibre.NavigationControl({ visualizePitch: true, visualizeRoll: true }),
  attribution: () => new maplibre.AttributionControl({ compact: true, customAttribution: 'a' }),
  logo: () => new maplibre.LogoControl(),
  scale: () => new maplibre.ScaleControl(),
  fullscreen: () => new maplibre.FullscreenControl(),
  globe: () => new maplibre.GlobeControl(),
  geolocate: () => new maplibre.GeolocateControl({ trackUserLocation: true, showUserHeading: true }),
}
for (const [name, create] of Object.entries(controls)) {
  add(`control-${name}-add-remove`, async (map) => {
    const control = create()
    map.addControl(control)
    await idle(map)
    map.removeControl(control)
  })
  const control: { current?: any } = {}
  add(`control-${name}-same-instance`, async (map) => {
    control.current ??= create()
    map.addControl(control.current)
    await idle(map)
    map.removeControl(control.current)
  })
}
add('control-navigation-drag-compass', async (map) => {
  const control = new maplibre.NavigationControl()
  map.addControl(control)
  const compass = map.getContainer().querySelector('.maplibregl-ctrl-compass')
  const { left, top } = compass.getBoundingClientRect()
  for (const [type, x, target] of [
    ['mousedown', 5, compass],
    ['mousemove', 15, window],
    ['mousemove', 25, window],
  ] as const) {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, buttons: 1, clientX: left + x, clientY: top + 5 }))
  }
  await frame()
  map.removeControl(control)
  map.jumpTo({ bearing: 0, pitch: 20 })
})
add('control-geolocate-tracking', async (map) => {
  const { geolocation } = navigator
  const position = { timestamp: 1, coords: { latitude: 1, longitude: 1, accuracy: 10, heading: null, speed: null } }
  let watches = 0
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (success: any) => success(position),
      watchPosition(success: any) {
        watches++
        setTimeout(() => success(position))
        return 1
      },
      clearWatch: () => watches--,
    },
  })
  try {
    const control = new maplibre.GeolocateControl({ trackUserLocation: true, fitBoundsOptions: { duration: 0 } })
    map.addControl(control)
    while (!control._setup) await frame()
    control.trigger()
    await once(control, 'geolocate')
    await frame()
    map.removeControl(control)
    if (watches) throw new Error('The position is still watched')
  } finally {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation })
    map.jumpTo({ center: [0, 0], zoom: 1 })
  }
})

add('custom-layer', async (map) => {
  let removed = false
  map.addLayer({
    id: 'custom',
    type: 'custom',
    onAdd: () => {},
    onRemove() {
      removed = true
    },
    render: () => {},
  })
  await idle(map)
  map.removeLayer('custom')
  if (!removed) throw new Error('onRemove was not called')
})
add('image-add-update-remove', async (map) => {
  map.addImage('dot', { width: 8, height: 8, data: new Uint8Array(256) })
  map.updateImage('dot', { width: 8, height: 8, data: new Uint8Array(256).fill(9) })
  map.removeImage('dot')
  map.addImage('bitmap', await createBitmap('blue', 16), { sdf: true, stretchX: [[0, 8]] })
  map.removeImage('bitmap')
})
add('icon-image', async (map) => {
  map.addImage('dot', { width: 8, height: 8, data: new Uint8Array(256).fill(9) })
  map.addSource('points', sources.points)
  map.addLayer({ id: 'icons', type: 'symbol', source: 'points', layout: { 'icon-image': 'dot' } })
  await idle(map)
  map.removeLayer('icons')
  map.removeSource('points')
  map.removeImage('dot')
})
add('pattern-image', async (map) => {
  map.addImage('dot', { width: 8, height: 8, data: new Uint8Array(256).fill(9) })
  map.addSource('polygons', sources.polygons)
  map.addLayer({ id: 'pattern', type: 'fill', source: 'polygons', paint: { 'fill-pattern': 'dot' } })
  await idle(map)
  map.removeLayer('pattern')
  map.removeSource('polygons')
  map.removeImage('dot')
})
add('load-image', async (map) => {
  const { data } = await map.loadImage('raster://image')
  data.close()
})
add('image-source-update', async (map) => {
  const coordinates = [
    [-20, 20],
    [20, 20],
    [20, -20],
    [-20, -20],
  ]
  map.addSource('image', { type: 'image', url: 'raster://image', coordinates })
  map.addLayer({ id: 'image', type: 'raster', source: 'image' })
  await idle(map)
  map.getSource('image').updateImage({ url: 'raster://other', coordinates })
  await idle(map)
  map.removeLayer('image')
  map.removeSource('image')
})
add('canvas-source', async (map) => {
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
  map.removeLayer('canvas')
  map.removeSource('canvas')
})

add('listeners-on-off', async (map) => {
  const listener = () => {}
  const subscriptions = ['click', 'mouseenter', 'mouseleave', 'mousemove'].map((type) => map.on(type, 'background', listener))
  mouse(map, 'mousemove', 50, 50)
  mouse(map, 'click', 50, 50)
  for (const subscription of subscriptions) subscription.unsubscribe()
  map.on('move', listener)
  map.off('move', listener)
  map.once('move', listener)
  map.jumpTo({ center: [1, 1] })
  map.jumpTo({ center: [0, 0] })
})
add('once-layer-listener', (map) =>
  withLayer(map, 'fill', async () => {
    const { x, y } = map.project([10, 10])
    for (const type of ['click', 'mouseenter']) {
      const called = new Promise((resolve) => map.once(type, 'fill', resolve))
      mouse(map, 'mousemove', x, y)
      mouse(map, 'click', x, y)
      await called
    }
  }),
)
add('camera-animations', async (map) => {
  map.flyTo({ center: [50, 50], zoom: 4, duration: 100_000, essential: true })
  await frame()
  map.stop()
  map.easeTo({ center: [0, 0], zoom: 1, duration: 20, essential: true })
  await once(map, 'moveend')
  map.fitBounds(
    [
      [-10, -10],
      [10, 10],
    ],
    { animate: false },
  )
  map.jumpTo({ center: [0, 0], zoom: 1, pitch: 20 })
})
add('drag-pan', async (map) => {
  mouse(map, 'mousedown', 60, 60)
  for (const x of [70, 80, 90]) {
    map
      .getCanvas()
      .dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: map.getCanvas().getBoundingClientRect().left + x, clientY: 60 }),
      )
    await frame()
  }
  mouse(map, 'mouseup', 90, 60)
  await frame()
  map.stop()
  map.jumpTo({ center: [0, 0], zoom: 1 })
})
add('toggle-handlers', (map) => {
  for (const handler of [
    'scrollZoom',
    'boxZoom',
    'dragRotate',
    'dragPan',
    'keyboard',
    'doubleClickZoom',
    'touchZoomRotate',
    'touchPitch',
  ]) {
    map[handler].disable()
    map[handler].enable()
  }
})
add('resize', async (map) => {
  map.getContainer().style.width = '160px'
  map.resize()
  await idle(map)
  map.getContainer().style.width = '128px'
  map.resize()
  await idle(map)
})
add('terrain-toggle', (map) =>
  withLayer(map, 'hillshade', async () => {
    map.setTerrain({ source: 'dem' })
    await idle(map)
    map.setTerrain(null)
    await idle(map)
  }),
)
add('terrain-with-raster', (map) =>
  withLayer(map, 'raster', async () => {
    map.addSource('dem', sources.dem)
    map.setTerrain({ source: 'dem', exaggeration: 2 })
    await idle(map)
    map.queryTerrainElevation([0, 0])
    map.setTerrain(null)
    map.removeSource('dem')
  }),
)
add('terrain-marker', async (map) => {
  map.addSource('dem', sources.dem)
  map.setTerrain({ source: 'dem' })
  const marker = new maplibre.Marker().setLngLat([0, 0]).addTo(map)
  await idle(map)
  marker.remove()
  map.setTerrain(null)
  map.removeSource('dem')
})
add('globe-toggle', (map) =>
  withLayer(map, 'raster', async () => {
    map.setProjection({ type: 'globe' })
    await idle(map)
    map.setProjection({ type: 'mercator' })
    await idle(map)
  }),
)
add('sky-light', async (map) => {
  map.setSky({ 'sky-color': 'blue' })
  map.setLight({ anchor: 'map', color: 'red' })
  await idle(map)
  map.setSky(undefined)
})
add('sprite-add-remove', async (map) => {
  map.addSprite('extra', 'sprite://sprite')
  await idle(map)
  map.removeSprite('extra')
})
add('set-glyphs', async (map) => {
  map.setGlyphs('glyphs://other/{fontstack}/{range}')
  map.setGlyphs('glyphs://{fontstack}/{range}')
  await idle(map)
})
add('set-style-diff', async (map) => {
  map.setStyle(createStyle('circle'))
  await idle(map)
  map.setStyle(createStyle('fill'))
  await idle(map)
  map.setStyle({ ...emptyStyle, glyphs: 'glyphs://{fontstack}/{range}' })
  await idle(map)
})
add('set-style-full', async (map) => {
  map.setStyle(createStyle('symbol'), { diff: false })
  await once(map, 'idle')
  map.setStyle(createStyle('raster'), { diff: false })
  await once(map, 'idle')
  map.setStyle({ ...emptyStyle, glyphs: 'glyphs://{fontstack}/{range}' }, { diff: false })
  await once(map, 'idle')
})
add('set-style-while-tiles-load', async (map) => {
  map.setStyle(createStyle('raster', { sources: { raster: { ...sources.raster, tiles: ['pending://{z}/{x}/{y}'] } } }), { diff: false })
  const { started } = pending
  while (pending.started === started) await frame()
  map.setStyle({ ...emptyStyle, glyphs: 'glyphs://{fontstack}/{range}' }, { diff: false })
  await once(map, 'idle')
})
add('set-style-while-style-loads', async (map) => {
  map.setStyle('pending://style', { diff: false })
  await frame()
  map.setStyle({ ...emptyStyle, glyphs: 'glyphs://{fontstack}/{range}' }, { diff: false })
  await once(map, 'idle')
})
add('transform-request', (map) => {
  map.setTransformRequest((url: string) => ({ url }))
  map.setTransformRequest(null)
})
add('global-state', async (map) => {
  map.setGlobalStateProperty('mode', 'dark')
  await idle(map)
})
add('elevation-and-projection-queries', (map) => {
  map.project([1, 1])
  map.unproject([1, 1])
  map.getBounds()
  map.getStyle()
})
