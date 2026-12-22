export const packages = { 'maplibre-gl': '6.23.1' }
export const imports = ['maplibre-gl', 'maplibre-gl/dist/maplibre-gl-worker.mjs']

export let maplibre: any

const blank = (color: string, size = 256) => {
  const canvas = new OffscreenCanvas(size, size)
  const context = canvas.getContext('2d')!
  context.fillStyle = color
  context.fillRect(0, 0, size, size)
  return canvas
}
export const createBitmap = (color = 'red', size?: number) => createImageBitmap(blank(color, size))

type Field = readonly [field: number, value: number | string | Uint8Array | readonly number[]]

const encodeVarint = (value: number, bytes: number[]) => {
  while (value > 127) {
    bytes.push((value & 127) | 128)
    value >>>= 7
  }
  bytes.push(value)
}
const encode = (fields: readonly Field[]): Uint8Array => {
  const bytes: number[] = []
  for (const [field, value] of fields) {
    if (typeof value === 'number') {
      encodeVarint(field << 3, bytes)
      encodeVarint(value, bytes)
      continue
    }
    let content: ArrayLike<number>
    if (typeof value === 'string') content = new TextEncoder().encode(value)
    else if (value instanceof Uint8Array) content = value
    else {
      const packed: number[] = []
      for (const item of value) encodeVarint(item, packed)
      content = packed
    }
    encodeVarint((field << 3) | 2, bytes)
    encodeVarint(content.length, bytes)
    for (let i = 0; i < content.length; i++) bytes.push(content[i])
  }
  return new Uint8Array(bytes)
}
const zigzag = (value: number) => (value << 1) ^ (value >> 31)

const feature = (id: number, type: number, geometry: readonly number[]): Field => [
  2,
  encode([
    [1, id],
    [2, [0, 0]],
    [3, type],
    [4, geometry],
  ]),
]
// A Mapbox vector tile with a polygon, a line and a point.
const vectorTile = encode([
  [
    3,
    encode([
      [15, 2],
      [1, 'shapes'],
      feature(1, 3, [9, zigzag(500), zigzag(500), 26, zigzag(2000), 0, 0, zigzag(2000), zigzag(-2000), 0, 15]),
      feature(2, 2, [9, zigzag(100), zigzag(100), 10, zigzag(3000), zigzag(3000)]),
      feature(3, 1, [9, zigzag(2048), zigzag(2048)]),
      [3, 'name'],
      [4, encode([[1, 'abc']])],
      [5, 4096],
    ]),
  ],
])
const glyphs = encode([
  [
    1,
    encode([
      [1, 'Test'],
      [2, '0-255'],
      ...['a', 'b', 'c'].map((letter): Field => [
        3,
        encode([
          [1, letter.charCodeAt(0)],
          [2, new Uint8Array(16 * 16).fill(200)],
          [3, 10],
          [4, 10],
          [5, zigzag(0)],
          [6, zigzag(-10)],
          [7, 12],
        ]),
      ]),
    ]),
  ],
])

export const pending: { aborted: number; started: number } = { aborted: 0, started: 0 }

export const load = async (importPackage: (name: string) => Promise<any>) => {
  if (typeof document === 'undefined') {
    // The bundle also is the worker script, see setWorkerUrl. Only the worker of maplibre runs there.
    await importPackage('maplibre-gl/dist/maplibre-gl-worker.mjs')
    await new Promise(() => {})
  }
  maplibre = await importPackage('maplibre-gl')
  maplibre.setWorkerUrl(new URL('/bundle.js', location.href).href)
  maplibre.addProtocol('raster', async () => ({ data: await createBitmap() }))
  maplibre.addProtocol('dem', async () => ({ data: await createBitmap('rgb(1, 134, 170)') }))
  maplibre.addProtocol('vector', async () => ({ data: vectorTile.slice().buffer }))
  maplibre.addProtocol('glyphs', async () => ({ data: glyphs.slice().buffer }))
  maplibre.addProtocol('sprite', async ({ type }: any) =>
    type === 'json' ? { data: { icon: { width: 16, height: 16, x: 0, y: 0, pixelRatio: 1 } } } : { data: await createBitmap('green', 16) },
  )
  maplibre.addProtocol('failing', async () => {
    throw new Error('expected')
  })
  maplibre.addProtocol(
    'pending',
    (_: any, { signal }: AbortController) =>
      new Promise((_, reject) => {
        pending.started++
        signal.addEventListener(
          'abort',
          () => {
            pending.aborted++
            reject(new DOMException('aborted', 'AbortError'))
          },
          { once: true },
        )
      }),
  )
}

export const emptyStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': 'white' } }],
}

export const polygon = (offset = 0) => ({
  type: 'Feature',
  id: 1,
  properties: { name: 'abc', height: 100_000 },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [offset, 0],
        [offset + 40, 0],
        [offset + 40, 40],
        [offset, 40],
        [offset, 0],
      ],
    ],
  },
})
export const pointFeatures = (count = 20) => ({
  type: 'FeatureCollection',
  features: Array.from({ length: count }, (_, id) => ({
    type: 'Feature',
    id,
    properties: { name: 'abc', weight: id },
    geometry: { type: 'Point', coordinates: [id, id] },
  })),
})

export const sources: Record<string, any> = {
  polygons: { type: 'geojson', data: { type: 'FeatureCollection', features: [polygon()] } },
  points: { type: 'geojson', data: pointFeatures() },
  clusters: { type: 'geojson', data: pointFeatures(), cluster: true },
  lines: {
    type: 'geojson',
    lineMetrics: true,
    data: {
      type: 'LineString',
      coordinates: [
        [-40, 0],
        [40, 10],
      ],
    },
  },
  raster: { type: 'raster', tiles: ['raster://{z}/{x}/{y}'], tileSize: 256, maxzoom: 2 },
  dem: { type: 'raster-dem', tiles: ['dem://{z}/{x}/{y}'], tileSize: 256, maxzoom: 2 },
  vector: { type: 'vector', tiles: ['vector://{z}/{x}/{y}'], maxzoom: 2 },
}

const text = { 'text-field': 'abc', 'text-font': ['Test'], 'text-allow-overlap': true }

export const layers: Record<string, any> = {
  fill: { type: 'fill', source: 'polygons', paint: { 'fill-color': 'red', 'fill-opacity': 0.5 } },
  'fill-expression': {
    type: 'fill',
    source: 'polygons',
    paint: { 'fill-color': ['case', ['boolean', ['feature-state', 'hover'], false], 'red', 'blue'] },
  },
  'fill-extrusion': { type: 'fill-extrusion', source: 'polygons', paint: { 'fill-extrusion-height': ['get', 'height'] } },
  line: { type: 'line', source: 'lines', paint: { 'line-width': 4 } },
  'line-dash': { type: 'line', source: 'lines', paint: { 'line-width': 4, 'line-dasharray': [2, 1] } },
  'line-gradient': {
    type: 'line',
    source: 'lines',
    paint: { 'line-width': 4, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, 'red', 1, 'blue'] },
  },
  circle: { type: 'circle', source: 'points', paint: { 'circle-radius': 5 } },
  heatmap: { type: 'heatmap', source: 'points' },
  symbol: { type: 'symbol', source: 'points', layout: text },
  cluster: { type: 'circle', source: 'clusters', filter: ['has', 'point_count'] },
  raster: { type: 'raster', source: 'raster' },
  hillshade: { type: 'hillshade', source: 'dem' },
  'color-relief': {
    type: 'color-relief',
    source: 'dem',
    paint: { 'color-relief-color': ['interpolate', ['linear'], ['elevation'], 0, 'red', 1000, 'blue'] },
  },
  'vector-fill': { type: 'fill', source: 'vector', 'source-layer': 'shapes' },
  'vector-symbol': { type: 'symbol', source: 'vector', 'source-layer': 'shapes', layout: { ...text, 'text-field': ['get', 'name'] } },
}

export const createStyle = (layer: string, extra: any = {}) => {
  const { source } = layers[layer]
  return {
    ...emptyStyle,
    glyphs: 'glyphs://{fontstack}/{range}',
    sources: { [source]: sources[source] },
    layers: [...emptyStyle.layers, { id: layer, ...layers[layer] }],
    ...extra,
  }
}

export const createContainer = () => {
  const container = document.body.appendChild(document.createElement('div'))
  container.style.cssText = 'position:relative;width:128px;height:128px'
  return container
}

export const createMap = (options: any = {}) => {
  const container = createContainer()
  const map = new maplibre.Map({ container, style: emptyStyle, fadeDuration: 0, attributionControl: false, zoom: 1, ...options })
  const errors: Error[] = []
  map.on('error', ({ error }: any) => {
    errors.push(error)
  })
  return { container, errors, map }
}

export const once = (target: any, event: string): Promise<any> => new Promise((resolve) => target.once(event, resolve))

export const idle = async (map: any) => {
  map.triggerRepaint()
  await once(map, 'idle')
}
