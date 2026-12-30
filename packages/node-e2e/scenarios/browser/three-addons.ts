import type { Scenario } from '../../src/types.ts'
import {
  createCamera,
  createRenderer,
  disposeRenderer,
  frame,
  getSharedRenderer,
  pointer,
  version,
  withSharedRenderer,
} from './shared/three.ts'

export const packages = { three: version }
const addonPaths = [
  'three/addons/controls/ArcballControls.js',
  'three/addons/controls/DragControls.js',
  'three/addons/controls/FirstPersonControls.js',
  'three/addons/controls/FlyControls.js',
  'three/addons/controls/MapControls.js',
  'three/addons/controls/OrbitControls.js',
  'three/addons/controls/PointerLockControls.js',
  'three/addons/controls/TrackballControls.js',
  'three/addons/controls/TransformControls.js',
  'three/addons/csm/CSM.js',
  'three/addons/effects/AnaglyphEffect.js',
  'three/addons/effects/OutlineEffect.js',
  'three/addons/effects/ParallaxBarrierEffect.js',
  'three/addons/effects/StereoEffect.js',
  'three/addons/environments/RoomEnvironment.js',
  'three/addons/exporters/GLTFExporter.js',
  'three/addons/exporters/PLYExporter.js',
  'three/addons/exporters/STLExporter.js',
  'three/addons/geometries/RoundedBoxGeometry.js',
  'three/addons/helpers/ViewHelper.js',
  'three/addons/interactive/HTMLMesh.js',
  'three/addons/interactive/InteractiveGroup.js',
  'three/addons/interactive/SelectionBox.js',
  'three/addons/interactive/SelectionHelper.js',
  'three/addons/lines/Line2.js',
  'three/addons/lines/LineGeometry.js',
  'three/addons/lines/LineMaterial.js',
  'three/addons/loaders/FBXLoader.js',
  'three/addons/loaders/GLTFLoader.js',
  'three/addons/loaders/HDRLoader.js',
  'three/addons/loaders/MTLLoader.js',
  'three/addons/loaders/OBJLoader.js',
  'three/addons/loaders/PLYLoader.js',
  'three/addons/loaders/STLLoader.js',
  'three/addons/loaders/SVGLoader.js',
  'three/addons/math/Capsule.js',
  'three/addons/math/Octree.js',
  'three/addons/misc/GPUComputationRenderer.js',
  'three/addons/objects/Lensflare.js',
  'three/addons/objects/MarchingCubes.js',
  'three/addons/objects/Reflector.js',
  'three/addons/objects/Sky.js',
  'three/addons/objects/Water.js',
  'three/addons/postprocessing/AfterimagePass.js',
  'three/addons/postprocessing/BloomPass.js',
  'three/addons/postprocessing/BokehPass.js',
  'three/addons/postprocessing/ClearPass.js',
  'three/addons/postprocessing/CubeTexturePass.js',
  'three/addons/postprocessing/DotScreenPass.js',
  'three/addons/postprocessing/EffectComposer.js',
  'three/addons/postprocessing/FXAAPass.js',
  'three/addons/postprocessing/FilmPass.js',
  'three/addons/postprocessing/GlitchPass.js',
  'three/addons/postprocessing/HalftonePass.js',
  'three/addons/postprocessing/LUTPass.js',
  'three/addons/postprocessing/MaskPass.js',
  'three/addons/postprocessing/OutlinePass.js',
  'three/addons/postprocessing/OutputPass.js',
  'three/addons/postprocessing/RenderPass.js',
  'three/addons/postprocessing/RenderPixelatedPass.js',
  'three/addons/postprocessing/RenderTransitionPass.js',
  'three/addons/postprocessing/SMAAPass.js',
  'three/addons/postprocessing/SSAARenderPass.js',
  'three/addons/postprocessing/ShaderPass.js',
  'three/addons/postprocessing/UnrealBloomPass.js',
  'three/addons/renderers/CSS2DRenderer.js',
  'three/addons/renderers/CSS3DRenderer.js',
  'three/addons/renderers/SVGRenderer.js',
  'three/addons/shaders/SepiaShader.js',
  'three/addons/utils/SkeletonUtils.js',
  'three/addons/utils/WorkerPool.js',
]
export const imports = ['three', ...addonPaths]

let three: any
let addons: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  three = await importPackage('three')
  // The index of all addons imports a module from a CDN.
  const modules = await Promise.all(addonPaths.map(importPackage))
  addons = Object.assign({}, ...modules, { SkeletonUtils: modules[addonPaths.indexOf('three/addons/utils/SkeletonUtils.js')] })
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, use: (renderer: any) => unknown) => {
  scenarios[name] = withSharedRenderer(() => three, use)
}

const createMesh = () => new three.Mesh(new three.BoxGeometry(), new three.MeshStandardMaterial())
const createScene = () => new three.Scene().add(new three.DirectionalLight(), createMesh())
const disposeTree = (root: any) =>
  root.traverse((object: any) => {
    object.geometry?.dispose()
    for (const material of [object.material].flat()) material?.dispose()
    object.dispose?.()
  })
const createTexture = () => {
  const texture = new three.DataTexture(new Uint8Array(64).fill(200), 4, 4)
  texture.needsUpdate = true
  return texture
}

const createCubeTexture = () => {
  const faces = Array.from({ length: 6 }, () => Object.assign(document.createElement('canvas'), { width: 4, height: 4 }))
  const texture = new three.CubeTexture(faces)
  texture.needsUpdate = true
  return texture
}

const controls: Record<string, (camera: any, element?: HTMLElement) => any> = {
  arcball: (camera, element) => new addons.ArcballControls(camera, element, new three.Scene()),
  drag: (camera, element) => new addons.DragControls([createMesh()], camera, element),
  'first-person': (camera, element) => new addons.FirstPersonControls(camera, element),
  fly: (camera, element) => new addons.FlyControls(camera, element),
  map: (camera, element) => new addons.MapControls(camera, element),
  orbit: (camera, element) => Object.assign(new addons.OrbitControls(camera, element), { enableDamping: true }),
  'pointer-lock': (camera, element) => new addons.PointerLockControls(camera, element),
  trackball: (camera, element) => new addons.TrackballControls(camera, element),
  transform: (camera, element) => new addons.TransformControls(camera, element),
}
const update = (control: any) => {
  if (control.update?.length === 1) control.update(0.1)
  else control.update?.()
}
const wheelAndKeys = (element: HTMLElement) => {
  element.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 }))
  for (const type of ['keydown', 'keyup'])
    document.body.dispatchEvent(new KeyboardEvent(type, { bubbles: true, key: 'Control', code: 'KeyW' }))
}
const interactions: Record<string, (element: HTMLElement, control: any) => unknown> = {
  unused: () => {},
  used: (element, control) => {
    pointer(element, 'pointerdown', 20, 20, { buttons: 1 })
    pointer(element, 'pointermove', 40, 30, { buttons: 1 })
    pointer(element, 'pointerup', 40, 30)
    wheelAndKeys(element)
    update(control)
  },
  'while-dragging': (element, control) => {
    pointer(element, 'pointerdown', 20, 20, { buttons: 1 })
    pointer(element, 'pointermove', 40, 30, { buttons: 1 })
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Control' }))
    update(control)
  },
  'while-pinching': (element) => {
    pointer(element, 'pointerdown', 20, 20, { pointerId: 2, pointerType: 'touch' })
    pointer(element, 'pointerdown', 40, 20, { pointerId: 3, pointerType: 'touch', isPrimary: false })
    pointer(element, 'pointermove', 50, 30, { pointerId: 3, pointerType: 'touch', isPrimary: false })
  },
  reconnected: (element, control) => {
    control.disconnect?.()
    control.connect?.(element)
  },
}
for (const [name, create] of Object.entries(controls)) {
  for (const [interaction, use] of Object.entries(interactions)) {
    scenarios[`controls-${name}-${interaction}`] = {
      run() {
        // Synthetic pointers can't be captured.
        const element = getSharedRenderer(three).domElement
        element.setPointerCapture = element.releasePointerCapture = () => {}
        const control = create(createCamera(three), element)
        control.addEventListener('change', () => {})
        use(element, control)
        control.dispose()
      },
    }
  }
}
scenarios['controls-orbit-key-events'] = {
  run() {
    const control = new addons.OrbitControls(createCamera(three), getSharedRenderer(three).domElement)
    control.listenToKeyEvents(window)
    control.dispose()
  },
}
add('controls-transform-attached', (renderer) => {
  const camera = createCamera(three)
  const mesh = createMesh()
  const control = new addons.TransformControls(camera, renderer.domElement)
  control.attach(mesh)
  const scene = createScene().add(mesh, control.getHelper())
  for (const mode of ['translate', 'rotate', 'scale']) {
    control.setMode(mode)
    renderer.render(scene, camera)
  }
  control.detach()
  scene.remove(control.getHelper())
  control.dispose()
  disposeTree(scene)
})

const passes: Record<string, (scene: any, camera: any) => any> = {
  render: (scene, camera) => new addons.RenderPass(scene, camera),
  afterimage: () => new addons.AfterimagePass(),
  bloom: () => new addons.BloomPass(),
  bokeh: (scene, camera) => new addons.BokehPass(scene, camera, {}),
  clear: () => new addons.ClearPass(),
  'cube-texture': (_, camera) => new addons.CubeTexturePass(camera, createCubeTexture()),
  'dot-screen': () => new addons.DotScreenPass(),
  film: () => new addons.FilmPass(),
  fxaa: () => new addons.FXAAPass(),
  glitch: () => new addons.GlitchPass(),
  halftone: () => new addons.HalftonePass({}),
  lut: () => new addons.LUTPass(),
  mask: (scene, camera) => new addons.MaskPass(scene, camera),
  outline: (scene, camera) => new addons.OutlinePass(new three.Vector2(64, 64), scene, camera, [scene.children[1]]),
  output: () => new addons.OutputPass(),
  pixelated: (scene, camera) => new addons.RenderPixelatedPass(4, scene, camera),
  transition: (scene, camera) => new addons.RenderTransitionPass(scene, camera, new three.Scene(), camera),
  smaa: () => new addons.SMAAPass(),
  ssaa: (scene, camera) => new addons.SSAARenderPass(scene, camera),
  shader: () => new addons.ShaderPass(addons.SepiaShader),
  'unreal-bloom': () => new addons.UnrealBloomPass(new three.Vector2(64, 64), 1, 0, 0),
}
for (const [name, create] of Object.entries(passes)) {
  add(`pass-${name}`, async (renderer) => {
    const camera = createCamera(three)
    const scene = createScene()
    const composer = new addons.EffectComposer(renderer)
    composer.addPass(new addons.RenderPass(scene, camera))
    const pass = create(scene, camera)
    composer.addPass(pass)
    if (name === 'mask') composer.addPass(new addons.ClearMaskPass())
    if (name === 'smaa') await frame()
    composer.render(0.1)
    composer.setSize(32, 32)
    composer.render(0.1)
    if (name === 'cube-texture') pass.tCube.dispose()
    for (const pass of composer.passes) pass.dispose()
    composer.dispose()
    disposeTree(scene)
  })
}
add('composer-insert-remove-pass', (renderer) => {
  const composer = new addons.EffectComposer(renderer)
  const pass = new addons.FilmPass()
  composer.insertPass(pass, 0)
  composer.render(0.1)
  composer.removePass(pass)
  pass.dispose()
  composer.dispose()
})
scenarios['renderer-composer-dispose'] = {
  run() {
    const renderer = createRenderer(three)
    const camera = createCamera(three)
    const scene = createScene()
    const composer = new addons.EffectComposer(renderer)
    composer.addPass(new addons.RenderPass(scene, camera))
    composer.addPass(new addons.UnrealBloomPass(new three.Vector2(64, 64), 1, 0, 0))
    composer.addPass(new addons.OutputPass())
    composer.render(0.1)
    for (const pass of composer.passes) pass.dispose()
    composer.dispose()
    disposeTree(scene)
    disposeRenderer(renderer)
  },
}

for (const type of ['CSS2D', 'CSS3D'] as const) {
  const createLabel = (extra = '') =>
    new addons[`${type}Object`](Object.assign(document.createElement('div'), { textContent: `a${extra}` }))
  const createLabelRenderer = () => {
    const renderer = new addons[`${type}Renderer`]()
    renderer.setSize(64, 64)
    document.body.append(renderer.domElement)
    return renderer
  }
  scenarios[`${type}-renderer`] = {
    run() {
      const renderer = createLabelRenderer()
      renderer.render(new three.Scene().add(createLabel()), createCamera(three))
      renderer.domElement.remove()
    },
  }
  let renderer: any
  let scene: any
  const removals: Record<string, (label: any) => void> = {
    remove: (label) => scene.remove(label),
    'remove-from-parent': (label) => label.removeFromParent(),
    'remove-parent-group': (label) => {
      const group = new three.Group().add(label)
      scene.add(group)
      renderer.render(scene, createCamera(three))
      scene.remove(group)
      group.clear()
    },
    clear: () => scene.clear(),
  }
  for (const [name, remove] of Object.entries(removals)) {
    scenarios[`${type}-long-lived-renderer-${name}`] = {
      setup() {
        renderer ??= createLabelRenderer()
        scene ??= new three.Scene()
      },
      run() {
        const label = createLabel(name)
        scene.add(label)
        renderer.render(scene, createCamera(three))
        remove(label)
        const count = renderer.domElement.querySelectorAll('div > div > div').length
        if (count > 1) throw new Error(`${count} labels are still in the document`)
      },
    }
  }
}
scenarios['svg-renderer'] = {
  run() {
    const renderer = new addons.SVGRenderer()
    renderer.setSize(64, 64)
    document.body.append(renderer.domElement)
    const scene = createScene()
    renderer.render(scene, createCamera(three))
    disposeTree(scene)
    renderer.domElement.remove()
  },
}

add('gltf-round-trip', async (renderer) => {
  const scene = createScene()
  const data = await new addons.GLTFExporter().parseAsync(scene, { binary: true })
  const loaded = await new addons.GLTFLoader().parseAsync(data, '')
  renderer.render(loaded.scene, createCamera(three))
  disposeTree(loaded.scene)
  disposeTree(scene)
})
add('gltf-with-texture-animation', async (renderer) => {
  const mesh = createMesh()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 4
  canvas.getContext('2d')!.fillRect(0, 0, 2, 2)
  mesh.material.map = new three.CanvasTexture(canvas)
  mesh.name = 'box'
  const clip = new three.AnimationClip('move', 1, [new three.VectorKeyframeTrack('box.position', [0, 1], [0, 0, 0, 1, 1, 1])])
  const data = await new addons.GLTFExporter().parseAsync(new three.Scene().add(mesh), { binary: true, animations: [clip] })
  const { animations, scene } = await new addons.GLTFLoader().parseAsync(data, '')
  const mixer = new three.AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  mixer.update(0.1)
  renderer.render(scene, createCamera(three))
  mixer.stopAllAction()
  mixer.uncacheRoot(scene)
  scene.traverse((object: any) => {
    if (!object.material?.map) return
    object.material.map.dispose()
    object.material.map.source.data.close?.()
  })
  disposeTree(scene)
  mesh.material.map.dispose()
  disposeTree(mesh)
})
const loaders: Record<string, () => any> = {
  gltf: () => new addons.GLTFLoader(),
  obj: () => new addons.OBJLoader(),
  mtl: () => new addons.MTLLoader(),
  fbx: () => new addons.FBXLoader(),
  stl: () => new addons.STLLoader(),
  ply: () => new addons.PLYLoader(),
  svg: () => new addons.SVGLoader(),
  hdr: () => new addons.HDRLoader(),
}
for (const [name, create] of Object.entries(loaders)) {
  scenarios[`loader-${name}-not-found`] = {
    async run() {
      const loader = create()
      await loader.loadAsync('/missing').then(
        () => {
          throw new Error('Expected an error')
        },
        () => {},
      )
      loader.dispose?.()
    },
  }
}
scenarios['loader-obj'] = {
  run() {
    disposeTree(new addons.OBJLoader().parse('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'))
  },
}
scenarios['loader-stl-ply-round-trip'] = {
  run() {
    const mesh = createMesh()
    new addons.STLLoader().parse(new addons.STLExporter().parse(mesh)).dispose()
    new addons.PLYLoader().parse(new addons.PLYExporter().parse(mesh, () => {}, {})).dispose()
    disposeTree(mesh)
  },
}
scenarios['loader-svg'] = {
  run() {
    const { paths } = new addons.SVGLoader().parse('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L10 0L10 10Z"/></svg>')
    for (const path of paths) for (const shape of addons.SVGLoader.createShapes(path)) new three.ShapeGeometry(shape).dispose()
  },
}
scenarios['worker-pool'] = {
  async run() {
    const url = URL.createObjectURL(new Blob(['onmessage = ({ data }) => postMessage(data)']))
    const pool = new addons.WorkerPool(2)
    pool.setWorkerCreator(() => new Worker(url))
    await Promise.all([1, 2, 3, 4].map((id) => pool.postMessage({ id })))
    pool.dispose()
    URL.revokeObjectURL(url)
  },
}

const objects: Record<string, () => any> = {
  reflector: () => new addons.Reflector(new three.PlaneGeometry(), { textureWidth: 16, textureHeight: 16 }),
  water: () => new addons.Water(new three.PlaneGeometry(), { textureWidth: 16, textureHeight: 16, waterNormals: null }),
  sky: () => new addons.Sky(),
  lensflare: () => {
    const flare = new addons.Lensflare()
    flare.addElement(new addons.LensflareElement(createTexture(), 32))
    return flare
  },
  'marching-cubes': () => {
    const cubes = new addons.MarchingCubes(8, new three.MeshBasicMaterial())
    cubes.addBall(0.5, 0.5, 0.5, 0.5, 12)
    cubes.update()
    return cubes
  },
  line2: () => {
    const geometry = new addons.LineGeometry()
    geometry.setPositions([0, 0, 0, 1, 1, 1])
    return new addons.Line2(geometry, new addons.LineMaterial({ linewidth: 5 }))
  },
  text: () => new three.Mesh(new addons.RoundedBoxGeometry(), new three.MeshBasicMaterial()),
  'html-mesh': () => new addons.HTMLMesh(Object.assign(document.createElement('div'), { textContent: 'a' })),
}
for (const [name, create] of Object.entries(objects)) {
  add(`object-${name}`, (renderer) => {
    const object = create()
    const scene = new three.Scene().add(object)
    renderer.render(scene, createCamera(three))
    renderer.render(scene, createCamera(three))
    scene.remove(object)
    object.geometry?.dispose()
    object.dispose?.()
    if (!object.dispose || !['reflector', 'water', 'lensflare', 'html-mesh'].includes(name)) object.material.dispose()
  })
}
add('html-mesh-in-document', async (renderer) => {
  const dom = document.body.appendChild(Object.assign(document.createElement('div'), { innerHTML: '<input value="a">' }))
  const mesh = new addons.HTMLMesh(dom)
  const group = new addons.InteractiveGroup()
  group.listenToPointerEvents(renderer, createCamera(three))
  group.add(mesh)
  renderer.render(new three.Scene().add(group), createCamera(three))
  dom.append('b')
  await frame()
  pointer(renderer.domElement, 'pointermove', 32, 32)
  group.disconnect()
  group.remove(mesh)
  mesh.dispose()
  dom.remove()
})
add('view-helper', (renderer) => {
  const helper = new addons.ViewHelper(createCamera(three), renderer.domElement)
  helper.setLabels('X', 'Y', 'Z')
  renderer.autoClear = false
  helper.render(renderer)
  renderer.autoClear = true
  renderer.setViewport(0, 0, 64, 64)
  helper.dispose()
})
add('selection-helper', (renderer) => {
  const helper = new addons.SelectionHelper(renderer, 'box')
  pointer(renderer.domElement, 'pointerdown', 10, 10)
  pointer(renderer.domElement, 'pointermove', 30, 30)
  pointer(renderer.domElement, 'pointerup', 30, 30)
  helper.dispose()
})
add('selection-box', () => {
  const scene = createScene()
  const camera = createCamera(three)
  camera.updateMatrixWorld()
  new addons.SelectionBox(camera, scene).select(new three.Vector3(-0.5, 0.5, 0.5), new three.Vector3(0.5, -0.5, 0.5))
  disposeTree(scene)
})
add('gpu-computation', (renderer) => {
  const compute = new addons.GPUComputationRenderer(4, 4, renderer)
  const variable = compute.addVariable('positions', 'void main() { gl_FragColor = vec4(1.0); }', compute.createTexture())
  compute.setVariableDependencies(variable, [variable])
  const error = compute.init()
  if (error) throw new Error(error)
  compute.compute()
  compute.dispose()
})
add('cascaded-shadow-maps', (renderer) => {
  renderer.shadowMap.enabled = true
  const camera = createCamera(three)
  const scene = createScene()
  const csm = new addons.CSM({ parent: scene, camera, cascades: 2, shadowMapSize: 16 })
  csm.setupMaterial(scene.children[1].material)
  csm.update()
  renderer.render(scene, camera)
  csm.remove()
  for (const light of csm.lights) light.dispose()
  csm.dispose()
  disposeTree(scene)
  renderer.shadowMap.enabled = false
})
add('room-environment', (renderer) => {
  const environment = new addons.RoomEnvironment()
  const generator = new three.PMREMGenerator(renderer)
  generator.fromScene(environment).dispose()
  generator.dispose()
  environment.dispose()
})
for (const effect of ['AnaglyphEffect', 'ParallaxBarrierEffect', 'StereoEffect', 'OutlineEffect']) {
  add(`effect-${effect}`, (renderer) => {
    const instance = new addons[effect](renderer)
    const scene = createScene()
    instance.setSize(64, 64)
    instance.render(scene, createCamera(three))
    instance.dispose?.()
    disposeTree(scene)
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, 64, 64)
  })
}
scenarios['skeleton-utils-clone'] = {
  run() {
    const geometry = new three.BoxGeometry()
    const mesh = new three.SkinnedMesh(geometry, new three.MeshBasicMaterial())
    const bone = new three.Bone()
    mesh.add(bone)
    mesh.bind(new three.Skeleton([bone]))
    disposeTree(addons.SkeletonUtils.clone(mesh))
    disposeTree(mesh)
  },
}
scenarios['octree-capsule'] = {
  run() {
    const scene = createScene()
    const octree = new addons.Octree()
    octree.fromGraphNode(scene)
    octree.capsuleIntersect(new addons.Capsule())
    disposeTree(scene)
  },
}
