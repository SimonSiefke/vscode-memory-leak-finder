import type { Scenario } from '../../src/types.ts'

export const packages = { zrender: '6.1.0' }

let zrender: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  zrender = await importPackage('zrender')
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

const createContainer = () => {
  const container = document.body.appendChild(document.createElement('div'))
  container.style.cssText = 'width:200px;height:100px'
  return container
}

const createShape = (extra: any = {}) =>
  new zrender.Rect({ shape: { x: 10, y: 10, width: 50, height: 50 }, style: { fill: 'red' }, ...extra })

const uses: Record<string, (zr: any) => unknown> = {
  shapes: async (zr) => {
    const group = new zrender.Group()
    group.add(createShape())
    group.add(new zrender.Circle({ shape: { cx: 50, cy: 50, r: 20 } }))
    group.add(new zrender.Text({ style: { text: '{a|rich} text', rich: { a: { fill: 'red' } } } }))
    zr.add(group)
    await frame()
    zr.remove(group)
  },
  'loading-image': async (zr) => {
    const image = new zrender.Image({ style: { image: '/missing.png', width: 10, height: 10 } })
    zr.add(image)
    await frame()
    zr.remove(image)
  },
  pattern: async (zr) => {
    const image = document.createElement('canvas')
    image.width = image.height = 4
    const shape = createShape({ style: { fill: { image, repeat: 'repeat' } } })
    zr.add(shape)
    await frame()
    zr.remove(shape)
  },
  'clip-path': async (zr) => {
    const shape = createShape()
    shape.setClipPath(new zrender.Circle({ shape: { r: 20 } }))
    zr.add(shape)
    await frame()
    shape.removeClipPath()
    zr.remove(shape)
  },
  'text-content': async (zr) => {
    const shape = createShape()
    shape.setTextContent(new zrender.Text({ style: { text: 'a' } }))
    shape.setTextGuideLine(
      new zrender.Polyline({
        shape: {
          points: [
            [0, 0],
            [1, 1],
          ],
        },
      }),
    )
    zr.add(shape)
    await frame()
    zr.remove(shape)
  },
  'looping-animation': async (zr) => {
    const shape = createShape()
    zr.add(shape)
    shape.animate('shape', true).when(1000, { width: 100 }).start()
    shape.animateTo({ style: { opacity: 0 } }, { duration: 100_000 })
    await frame()
    zr.remove(shape)
  },
  'path-morph': async (zr) => {
    const shape = createShape()
    zr.add(shape)
    zrender.morph.morphPath(new zrender.Circle({ shape: { cx: 50, cy: 50, r: 20 } }), shape, { duration: 100_000 })
    await frame()
    zr.remove(shape)
  },
  states: async (zr) => {
    const shape = createShape()
    shape.states = { emphasis: { style: { fill: 'blue' } } }
    shape.stateTransition = { duration: 100_000 }
    zr.add(shape)
    shape.useState('emphasis')
    await frame()
    shape.clearStates()
    zr.remove(shape)
  },
  'draggable-listeners': async (zr) => {
    const shape = createShape({ draggable: true })
    shape.on('mousedown', () => {})
    zr.add(shape)
    const root = zr.painter.getViewportRoot()
    const { left, top } = root.getBoundingClientRect()
    for (const [type, x] of [
      ['pointerdown', 20],
      ['pointermove', 40],
      ['pointerup', 40],
    ] as const) {
      root.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: left + x, clientY: top + 20 }))
      await frame()
    }
    zr.remove(shape)
  },
  layers: async (zr) => {
    const shape = createShape({ zlevel: 1 })
    zr.configLayer(1, { motionBlur: true })
    zr.add(shape)
    await frame()
    zr.remove(shape)
  },
  resize: (zr) => {
    zr.resize({ width: 150 })
    zr.resize({ width: 200 })
  },
  'svg-string': (zr) => {
    zrender.parseSVG('<svg viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>', {})
    zr.setBackgroundColor('white')
  },
}

export const scenarios: Record<string, Scenario> = {}

for (const renderer of ['canvas', 'svg']) {
  for (const [name, use] of Object.entries(uses)) {
    scenarios[`${renderer}-${name}-dispose`] = {
      async run() {
        const container = createContainer()
        const zr = zrender.init(container, { renderer })
        await use(zr)
        zr.dispose()
        container.remove()
      },
    }
    let container: HTMLElement
    let zr: any
    scenarios[`${renderer}-long-lived-${name}`] = {
      setup() {
        container = createContainer()
        zr = zrender.init(container, { renderer })
      },
      run: () => use(zr),
      teardown() {
        zr.dispose()
        container.remove()
      },
    }
  }
}
