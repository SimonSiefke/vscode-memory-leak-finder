import type { Scenario } from '../../../src/types.ts'

export const version = '0.188.0'

export const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

const createCanvas = () => {
  const canvas = document.body.appendChild(document.createElement('canvas'))
  canvas.width = canvas.height = 64
  canvas.style.cssText = 'width:64px;height:64px'
  return canvas
}

export const createRenderer = (three: any, options: any = {}) => {
  const canvas = createCanvas()
  const renderer = new three.WebGLRenderer({ canvas, ...options })
  renderer.setSize(64, 64, false)
  return renderer
}

export const disposeRenderer = (renderer: any) => {
  renderer.dispose()
  renderer.forceContextLoss()
  renderer.domElement.remove()
}

export const createCamera = (three: any) => {
  const camera = new three.PerspectiveCamera(60, 1, 0.1, 100)
  camera.position.z = 5
  return camera
}

// GPU resources are not visible in the heap snapshot. One function per WebGL object that is neither deleted nor collected makes them visible.
const markers = new WeakMap<object, () => void>()
const createMarker: Record<string, () => () => void> = {
  Buffer: () => function bufferNotReleased() {},
  Framebuffer: () => function framebufferNotReleased() {},
  Program: () => function programNotReleased() {},
  Texture: () => function textureNotReleased() {},
}
const trackResources = (gl: any) => {
  for (const [name, create] of Object.entries(createMarker)) {
    const createResource = gl[`create${name}`].bind(gl)
    const deleteResource = gl[`delete${name}`].bind(gl)
    gl[`create${name}`] = () => {
      const resource = createResource()
      markers.set(resource, create())
      return resource
    }
    gl[`delete${name}`] = (resource: any) => {
      markers.delete(resource)
      deleteResource(resource)
    }
  }
}

// Chrome drops the oldest of more than 16 WebGL contexts, so the scenarios of a page share one renderer.
let shared: any
export const getSharedRenderer = (three: any) => {
  if (!shared) {
    shared = createRenderer(three)
    trackResources(shared.getContext())
  }
  return shared
}

export const withSharedRenderer = (getThree: () => any, use: (renderer: any) => unknown): Scenario => ({
  async run() {
    await use(getSharedRenderer(getThree()))
  },
})

export const pointer = (target: Element, type: string, x: number, y: number, extra: any = {}) => {
  const { left, top } = target.getBoundingClientRect()
  const init = { bubbles: true, cancelable: true, clientX: left + x, clientY: top + y, pointerId: 1, pointerType: 'mouse', ...extra }
  target.dispatchEvent(new PointerEvent(type, init))
}
