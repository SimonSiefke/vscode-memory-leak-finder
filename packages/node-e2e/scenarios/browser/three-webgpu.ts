import type { Scenario } from '../../src/types.ts'
import { createCamera, frame, version } from './shared/three.ts'

export const packages = { three: version }
export const imports = ['three/webgpu', 'three/tsl']

let three: any
let tsl: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  three = await importPackage('three/webgpu')
  tsl = await importPackage('three/tsl')
}

// WebGPU is not available in headless Chrome with software rendering, so this uses the WebGL backend.
const createRenderer = async (options: any = {}) => {
  const canvas = document.body.appendChild(document.createElement('canvas'))
  const renderer = new three.WebGPURenderer({ canvas, forceWebGL: true, ...options })
  renderer.setSize(64, 64, false)
  await renderer.init()
  return renderer
}
const disposeRenderer = (renderer: any) => {
  const { gl } = renderer.backend
  renderer.dispose()
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  renderer.domElement.remove()
}

const createTexture = (size = 4) => {
  const texture = new three.DataTexture(new Uint8Array(size * size * 4).fill(200), size, size)
  texture.needsUpdate = true
  return texture
}
const createMesh = (material = new three.MeshStandardNodeMaterial()) => new three.Mesh(new three.BoxGeometry(), material)
const createScene = (...objects: any[]) => new three.Scene().add(new three.DirectionalLight(), ...objects)
const disposeTree = (root: any) =>
  root.traverse((object: any) => {
    object.geometry?.dispose()
    object.material?.dispose()
    object.dispose?.()
  })

const uses: Record<string, (renderer: any) => unknown> = {
  mesh: (renderer) => {
    const scene = createScene(createMesh())
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
  },
  'classic-material': (renderer) => {
    const scene = createScene(createMesh(new three.MeshPhongMaterial()))
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
  },
  texture: (renderer) => {
    const map = createTexture()
    const scene = createScene(createMesh(new three.MeshBasicNodeMaterial({ map })))
    renderer.render(scene, createCamera(three))
    map.dispose()
    disposeTree(scene)
  },
  'node-material': (renderer) => {
    const material = new three.MeshBasicNodeMaterial()
    material.colorNode = tsl.color('red').mul(tsl.uniform(0.5)).add(tsl.sin(tsl.time))
    const scene = createScene(createMesh(material))
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
  },
  'instanced-mesh': (renderer) => {
    const mesh = new three.InstancedMesh(new three.BoxGeometry(), new three.MeshBasicNodeMaterial(), 3)
    const scene = createScene(mesh)
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
  },
  'batched-mesh': (renderer) => {
    const mesh = new three.BatchedMesh(2, 100, 200, new three.MeshBasicNodeMaterial())
    const box = new three.BoxGeometry()
    mesh.addInstance(mesh.addGeometry(box))
    box.dispose()
    const scene = createScene(mesh)
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
  },
  'skinned-mesh': (renderer) => {
    const geometry = new three.BoxGeometry()
    const { count } = geometry.attributes.position
    geometry.setAttribute('skinIndex', new three.Uint16BufferAttribute(new Uint16Array(count * 4), 4))
    geometry.setAttribute('skinWeight', new three.Float32BufferAttribute(new Float32Array(count * 4).fill(0.25), 4))
    const mesh = new three.SkinnedMesh(geometry, new three.MeshStandardNodeMaterial())
    const bone = new three.Bone()
    mesh.add(bone)
    mesh.bind(new three.Skeleton([bone]))
    const scene = createScene(mesh)
    renderer.render(scene, createCamera(three))
    mesh.skeleton.dispose()
    disposeTree(scene)
  },
  'morph-targets': (renderer) => {
    const geometry = new three.BoxGeometry()
    geometry.morphAttributes.position = [geometry.attributes.position.clone()]
    const mesh = new three.Mesh(geometry, new three.MeshBasicNodeMaterial())
    mesh.morphTargetInfluences[0] = 0.5
    const scene = createScene(mesh)
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
  },
  'points-line-sprite': (renderer) => {
    const points = new three.Points(new three.BoxGeometry(), new three.PointsNodeMaterial())
    const line = new three.Line(new three.BoxGeometry(), new three.LineBasicNodeMaterial())
    const sprite = new three.Sprite(new three.SpriteNodeMaterial())
    renderer.render(createScene(points, line, sprite), createCamera(three))
    for (const object of [points, line]) disposeTree(object)
    sprite.material.dispose()
  },
  shadow: (renderer) => {
    renderer.shadowMap.enabled = true
    const mesh = createMesh()
    mesh.castShadow = mesh.receiveShadow = true
    const scene = createScene(mesh)
    const [light] = scene.children
    light.castShadow = true
    light.shadow.mapSize.set(16, 16)
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
    renderer.shadowMap.enabled = false
  },
  'point-light-shadow': (renderer) => {
    renderer.shadowMap.enabled = true
    const mesh = createMesh()
    mesh.castShadow = mesh.receiveShadow = true
    const light = new three.PointLight()
    light.castShadow = true
    light.shadow.mapSize.set(16, 16)
    light.position.set(2, 2, 2)
    const scene = new three.Scene().add(light, mesh)
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
    renderer.shadowMap.enabled = false
  },
  'render-target': (renderer) => {
    const target = new three.RenderTarget(16, 16, { samples: 4 })
    const scene = createScene(createMesh())
    renderer.setRenderTarget(target)
    renderer.render(scene, createCamera(three))
    renderer.setRenderTarget(null)
    target.dispose()
    disposeTree(scene)
  },
  environment: (renderer) => {
    const texture = createTexture(16)
    texture.mapping = three.EquirectangularReflectionMapping
    const scene = createScene(createMesh())
    scene.environment = scene.background = texture
    renderer.render(scene, createCamera(three))
    texture.dispose()
    disposeTree(scene)
  },
  'post-processing': (renderer) => {
    const scene = createScene(createMesh())
    const pipeline = new three.RenderPipeline(renderer)
    const pass = tsl.pass(scene, createCamera(three))
    pipeline.outputNode = pass.getTextureNode().mul(0.5)
    pipeline.render()
    pass.dispose()
    pipeline.dispose()
    disposeTree(scene)
  },
  compute: async (renderer) => {
    const buffer = tsl.instancedArray(4, 'float')
    const compute = tsl
      .Fn(() => {
        buffer.element(tsl.instanceIndex).assign(1)
      })()
      .compute(4)
    await renderer.computeAsync(compute)
    compute.dispose()
    buffer.value.dispose?.()
  },
  'compile-async': async (renderer) => {
    const scene = createScene(createMesh())
    await renderer.compileAsync(scene, createCamera(three))
    disposeTree(scene)
  },
  'fog-lights': (renderer) => {
    const scene = createScene(createMesh(), new three.PointLight(), new three.SpotLight(), new three.HemisphereLight())
    scene.fog = new three.Fog('red', 1, 10)
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
  },
  bundle: (renderer) => {
    const bundle = new three.BundleGroup().add(createMesh())
    const scene = createScene(bundle)
    renderer.render(scene, createCamera(three))
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
  },
}

let shared: Promise<any> | undefined
export const scenarios: Record<string, Scenario> = {}

for (const [name, use] of Object.entries(uses)) {
  scenarios[`renderer-${name}`] = {
    async run() {
      const renderer = await createRenderer()
      await use(renderer)
      disposeRenderer(renderer)
    },
  }
  const run = async () => {
    const renderer = await (shared ??= createRenderer())
    await use(renderer)
    await frame()
  }
  scenarios[`long-lived-renderer-${name}`] = {
    // The renderer keeps the last 11 scenes it rendered, more than the warmup runs of a measurement.
    async setup() {
      for (let i = 0; i < 12; i++) await run()
    },
    run,
  }
}

scenarios['renderer-unused'] = { run: async () => disposeRenderer(await createRenderer()) }
scenarios['renderer-scene-not-disposed'] = {
  async run() {
    const renderer = await createRenderer()
    renderer.render(createScene(createMesh()), createCamera(three))
    disposeRenderer(renderer)
  },
}
scenarios['renderer-animation-loop'] = {
  async run() {
    const renderer = await createRenderer()
    await new Promise<void>((resolve) => renderer.setAnimationLoop(() => resolve()))
    disposeRenderer(renderer)
  },
}
scenarios['renderer-resize'] = {
  async run() {
    const renderer = await createRenderer({ antialias: true })
    renderer.render(createScene(createMesh()), createCamera(three))
    renderer.setSize(32, 32, false)
    renderer.render(createScene(createMesh()), createCamera(three))
    disposeRenderer(renderer)
  },
}
// Assets that an application keeps while renderers come and go.
const kept: Record<string, () => (scene: any) => () => void> = {
  geometry: () => {
    const geometry = new three.BoxGeometry()
    return (scene) => {
      const mesh = new three.Mesh(geometry, new three.MeshBasicNodeMaterial())
      scene.add(mesh)
      return () => mesh.material.dispose()
    }
  },
  material: () => {
    const material = new three.MeshBasicNodeMaterial()
    return (scene) => {
      const mesh = createMesh(material)
      scene.add(mesh)
      return () => mesh.geometry.dispose()
    }
  },
  texture: () => {
    const map = createTexture()
    return (scene) => {
      const mesh = createMesh(new three.MeshBasicNodeMaterial({ map }))
      scene.add(mesh)
      return () => disposeTree(mesh)
    }
  },
}
for (const [name, create] of Object.entries(kept)) {
  let use: (scene: any) => () => void
  scenarios[`renderer-with-kept-${name}`] = {
    setup() {
      use = create()
    },
    async run() {
      const renderer = await createRenderer()
      const scene = new three.Scene()
      const dispose = use(scene)
      renderer.render(scene, createCamera(three))
      dispose()
      scene.clear()
      disposeRenderer(renderer)
    },
  }
}
