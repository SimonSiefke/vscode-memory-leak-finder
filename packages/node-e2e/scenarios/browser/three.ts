import type { Scenario } from '../../src/types.ts'
import { createCamera, createRenderer, disposeRenderer, frame, version, withSharedRenderer } from './shared/three.ts'

export const packages = { three: version }

let three: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  three = await importPackage('three')
}

const createTexture = (size = 4) => {
  const texture = new three.DataTexture(new Uint8Array(size * size * 4).fill(200), size, size)
  texture.needsUpdate = true
  return texture
}
const createCubeTexture = () => {
  const faces = Array.from({ length: 6 }, () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    canvas.getContext('2d')!.fillRect(0, 0, 16, 16)
    return canvas
  })
  const texture = new three.CubeTexture(faces)
  texture.needsUpdate = true
  return texture
}
const createEquirect = () => {
  const texture = new three.DataTexture(new Uint8Array(32 * 16 * 4).fill(200), 32, 16)
  texture.mapping = three.EquirectangularReflectionMapping
  texture.needsUpdate = true
  return texture
}

const createLitScene = () => {
  const scene = new three.Scene()
  const light = new three.DirectionalLight()
  light.position.set(1, 1, 1)
  scene.add(light)
  return scene
}

const createSkinnedMesh = () => {
  const geometry = new three.BoxGeometry()
  const { count } = geometry.attributes.position
  geometry.setAttribute('skinIndex', new three.Uint16BufferAttribute(new Uint16Array(count * 4), 4))
  const weights = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) weights[i * 4] = 1
  geometry.setAttribute('skinWeight', new three.Float32BufferAttribute(weights, 4))
  const mesh = new three.SkinnedMesh(geometry, new three.MeshStandardMaterial())
  const bone = new three.Bone()
  mesh.add(bone)
  mesh.bind(new three.Skeleton([bone]))
  return mesh
}
const createMorphMesh = () => {
  const geometry = new three.BoxGeometry()
  geometry.morphAttributes.position = [geometry.attributes.position.clone()]
  const mesh = new three.Mesh(geometry, new three.MeshBasicMaterial())
  mesh.morphTargetInfluences[0] = 0.5
  return mesh
}
const createInstancedMesh = () => {
  const mesh = new three.InstancedMesh(new three.BoxGeometry(), new three.MeshBasicMaterial(), 3)
  for (let i = 0; i < 3; i++) {
    mesh.setMatrixAt(i, new three.Matrix4().makeTranslation(i, 0, 0))
    mesh.setColorAt(i, new three.Color('red'))
  }
  return mesh
}
const createBatchedMesh = () => {
  const mesh = new three.BatchedMesh(2, 100, 200, new three.MeshBasicMaterial())
  const box = new three.BoxGeometry()
  mesh.addInstance(mesh.addGeometry(box))
  mesh.addInstance(mesh.addGeometry(box))
  box.dispose()
  return mesh
}

const disposeTree = (root: any) => {
  root.traverse((object: any) => {
    object.geometry?.dispose()
    for (const material of [object.material].flat()) material?.dispose()
    object.skeleton?.dispose()
    if (object !== root) object.dispose?.()
  })
  root.dispose?.()
}

const shape = () => new three.Shape([new three.Vector2(0, 0), new three.Vector2(1, 0), new three.Vector2(0, 1)])
const curve = () => new three.CatmullRomCurve3([new three.Vector3(-1, 0, 0), new three.Vector3(0, 1, 0), new three.Vector3(1, 0, 0)])

const geometries: Record<string, () => any> = {
  box: () => new three.BoxGeometry(),
  capsule: () => new three.CapsuleGeometry(),
  circle: () => new three.CircleGeometry(),
  cylinder: () => new three.CylinderGeometry(),
  icosahedron: () => new three.IcosahedronGeometry(),
  lathe: () => new three.LatheGeometry([new three.Vector2(0, 0), new three.Vector2(1, 1)]),
  plane: () => new three.PlaneGeometry(),
  shape: () => new three.ShapeGeometry(shape()),
  extrude: () => new three.ExtrudeGeometry(shape()),
  torus: () => new three.TorusKnotGeometry(),
  tube: () => new three.TubeGeometry(curve()),
}

const materials: Record<string, () => any> = {
  basic: () => new three.MeshBasicMaterial({ map: createTexture() }),
  lambert: () => new three.MeshLambertMaterial(),
  phong: () => new three.MeshPhongMaterial({ specularMap: createTexture() }),
  standard: () => new three.MeshStandardMaterial({ normalMap: createTexture() }),
  physical: () => new three.MeshPhysicalMaterial({ clearcoat: 1, sheen: 1, iridescence: 1 }),
  transmission: () => new three.MeshPhysicalMaterial({ transmission: 1, thickness: 1 }),
  toon: () => new three.MeshToonMaterial(),
  matcap: () => new three.MeshMatcapMaterial({ matcap: createTexture() }),
  normal: () => new three.MeshNormalMaterial(),
  depth: () => new three.MeshDepthMaterial(),
  wireframe: () => new three.MeshBasicMaterial({ wireframe: true }),
  'alpha-hash': () => new three.MeshBasicMaterial({ alphaHash: true, transparent: true }),
  'clipping-planes': () => new three.MeshBasicMaterial({ clippingPlanes: [new three.Plane(new three.Vector3(1, 0, 0))] }),
  'on-before-compile': () => {
    const material = new three.MeshBasicMaterial()
    material.onBeforeCompile = (shader: any) => {
      shader.uniforms.time = { value: 0 }
    }
    return material
  },
  shader: () =>
    new three.ShaderMaterial({
      uniforms: { color: { value: new three.Color('red') } },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }',
    }),
  'raw-shader-uniforms-group': () => {
    const group = new three.UniformsGroup()
    group.setName('Settings')
    group.add(new three.Uniform(new three.Vector4(1, 0, 0, 1)))
    const material = new three.RawShaderMaterial({
      glslVersion: three.GLSL3,
      vertexShader:
        'precision highp float; in vec3 position; uniform mat4 projectionMatrix, modelViewMatrix; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'precision highp float; uniform Settings { vec4 tint; }; out vec4 color; void main() { color = tint; }',
      uniformsGroups: [group],
    })
    material.addEventListener('dispose', () => group.dispose())
    return material
  },
}

const objects: Record<string, () => any> = {
  points: () => new three.Points(new three.BoxGeometry(), new three.PointsMaterial({ size: 1 })),
  line: () => new three.Line(new three.BufferGeometry().setFromPoints(curve().getPoints(10)), new three.LineBasicMaterial()),
  'line-dashed': () => {
    const line = new three.LineLoop(new three.BufferGeometry().setFromPoints(curve().getPoints(10)), new three.LineDashedMaterial())
    line.computeLineDistances()
    return line
  },
  sprite: () => new three.Sprite(new three.SpriteMaterial({ map: createTexture() })),
  'instanced-mesh': () => createInstancedMesh(),
  'batched-mesh': () => createBatchedMesh(),
  'skinned-mesh': () => createSkinnedMesh(),
  'morph-targets': () => createMorphMesh(),
  lod: () => {
    const lod = new three.LOD()
    lod.addLevel(new three.Mesh(new three.BoxGeometry(), new three.MeshBasicMaterial()), 0)
    lod.addLevel(new three.Mesh(new three.PlaneGeometry(), new three.MeshBasicMaterial()), 50)
    return lod
  },
  'multi-material': () =>
    new three.Mesh(
      new three.BoxGeometry(),
      Array.from({ length: 6 }, () => new three.MeshBasicMaterial()),
    ),
  'instanced-buffer-geometry': () => {
    const box = new three.BoxGeometry()
    const geometry = new three.InstancedBufferGeometry()
    geometry.index = box.index
    geometry.attributes = { ...box.attributes, offset: new three.InstancedBufferAttribute(new Float32Array(6), 3) }
    return new three.Mesh(geometry, new three.MeshBasicMaterial())
  },
  'interleaved-attributes': () => {
    const buffer = new three.InterleavedBuffer(new Float32Array(15), 5)
    const geometry = new three.BufferGeometry()
    geometry.setAttribute('position', new three.InterleavedBufferAttribute(buffer, 3, 0))
    geometry.setAttribute('uv', new three.InterleavedBufferAttribute(buffer, 2, 3))
    return new three.Mesh(geometry, new three.MeshBasicMaterial())
  },
}

const helpers: Record<string, () => any> = {
  arrow: () => new three.ArrowHelper(new three.Vector3(1, 0, 0)),
  axes: () => new three.AxesHelper(),
  box: () => new three.BoxHelper(new three.Mesh(new three.BoxGeometry())),
  camera: () => new three.CameraHelper(new three.PerspectiveCamera()),
  'directional-light': () => new three.DirectionalLightHelper(new three.DirectionalLight()),
  'spot-light': () => new three.SpotLightHelper(new three.SpotLight()),
  'point-light': () => new three.PointLightHelper(new three.PointLight()),
  grid: () => new three.GridHelper(),
  skeleton: () => new three.SkeletonHelper(createSkinnedMesh()),
}

const lights: Record<string, () => any> = {
  directional: () => new three.DirectionalLight(),
  point: () => new three.PointLight(),
  spot: () => new three.SpotLight(),
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, use: (renderer: any) => unknown) => {
  scenarios[name] = withSharedRenderer(() => three, use)
}

const renderOnce = (name: string, create: () => any, disposeTextures = false) =>
  add(name, (renderer) => {
    const scene = createLitScene()
    const object = create()
    scene.add(object)
    renderer.render(scene, createCamera(three))
    scene.remove(object)
    if (disposeTextures) {
      for (const value of Object.values<any>(object.material)) if (value?.isTexture) value.dispose()
    }
    disposeTree(object)
  })

for (const [name, create] of Object.entries(geometries)) {
  renderOnce(`geometry-${name}`, () => new three.Mesh(create(), new three.MeshBasicMaterial()))
}
for (const [name, create] of Object.entries(materials)) {
  renderOnce(`material-${name}`, () => new three.Mesh(new three.BoxGeometry(), create()), true)
}
for (const [name, create] of Object.entries(objects)) renderOnce(`object-${name}`, create, name === 'sprite')
for (const [name, create] of Object.entries(helpers)) renderOnce(`helper-${name}`, create)

const createMesh = (options: any = {}) => new three.Mesh(new three.BoxGeometry(), new three.MeshStandardMaterial(options))

for (const [name, create] of Object.entries(lights)) {
  for (const type of ['BasicShadowMap', 'PCFShadowMap', 'VSMShadowMap']) {
    add(`shadow-${name}-${type}`, (renderer) => {
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = three[type]
      const scene = new three.Scene()
      const light = create()
      light.castShadow = true
      light.shadow.mapSize.set(16, 16)
      light.position.set(1, 2, 3)
      const mesh = createMesh()
      mesh.castShadow = mesh.receiveShadow = true
      scene.add(light, mesh)
      renderer.render(scene, createCamera(three))
      light.dispose()
      disposeTree(mesh)
      renderer.shadowMap.enabled = false
    })
  }
}

add('shadow-custom-materials', (renderer) => {
  renderer.shadowMap.enabled = true
  const scene = createLitScene()
  const light = scene.children[0]
  light.castShadow = true
  light.shadow.mapSize.set(16, 16)
  const mesh = createMesh({ alphaTest: 0.5, map: createTexture() })
  mesh.castShadow = true
  mesh.customDepthMaterial = new three.MeshDepthMaterial({ depthPacking: three.RGBADepthPacking })
  scene.add(mesh)
  renderer.render(scene, createCamera(three))
  light.dispose()
  mesh.material.map.dispose()
  mesh.customDepthMaterial.dispose()
  disposeTree(mesh)
  renderer.shadowMap.enabled = false
})

const textures: Record<string, () => any> = {
  data: () => createTexture(),
  canvas: () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    canvas.getContext('2d')!.fillRect(0, 0, 8, 8)
    return new three.CanvasTexture(canvas)
  },
  float: () => {
    const texture = new three.DataTexture(new Float32Array(64), 4, 4, three.RGBAFormat, three.FloatType)
    texture.needsUpdate = true
    return texture
  },
  mipmaps: () => {
    const texture = createTexture(8)
    texture.generateMipmaps = true
    texture.minFilter = three.LinearMipmapLinearFilter
    return texture
  },
}
for (const [name, create] of Object.entries(textures)) {
  add(`texture-${name}-updated`, (renderer) => {
    const scene = new three.Scene()
    const texture = create()
    const mesh = new three.Mesh(new three.PlaneGeometry(), new three.MeshBasicMaterial({ map: texture }))
    scene.add(mesh)
    const camera = createCamera(three)
    renderer.render(scene, camera)
    texture.needsUpdate = true
    renderer.render(scene, camera)
    texture.dispose()
    disposeTree(mesh)
  })
}
add('texture-clones-share-source', (renderer) => {
  const texture = createTexture()
  const clones = [texture.clone(), texture.clone()]
  for (const map of [texture, ...clones]) renderer.initTexture(map)
  for (const map of [texture, ...clones]) map.dispose()
})
add('texture-video', async (renderer) => {
  const video = document.createElement('video')
  const texture = new three.VideoTexture(video)
  const mesh = new three.Mesh(new three.PlaneGeometry(), new three.MeshBasicMaterial({ map: texture }))
  const scene = new three.Scene().add(mesh)
  renderer.render(scene, createCamera(three))
  await frame()
  texture.dispose()
  disposeTree(mesh)
})

const targets: Record<string, () => any> = {
  plain: () => new three.WebGLRenderTarget(16, 16),
  multisampled: () => new three.WebGLRenderTarget(16, 16, { samples: 4 }),
  'depth-texture': () => new three.WebGLRenderTarget(16, 16, { depthTexture: new three.DepthTexture(16, 16) }),
  'multiple-textures': () => new three.WebGLRenderTarget(16, 16, { count: 2 }),
  cube: () => new three.WebGLCubeRenderTarget(16),
  '3d': () => new three.WebGL3DRenderTarget(16, 16, 2),
  array: () => new three.WebGLArrayRenderTarget(16, 16, 2),
}
for (const [name, create] of Object.entries(targets)) {
  add(`render-target-${name}`, (renderer) => {
    const target = create()
    const mesh = createMesh()
    const scene = createLitScene().add(mesh)
    renderer.setRenderTarget(target)
    renderer.render(scene, createCamera(three))
    renderer.setRenderTarget(null)
    if (name === 'plain') renderer.readRenderTargetPixels(target, 0, 0, 1, 1, new Uint8Array(4))
    target.setSize(8, 8, target.depth)
    renderer.setRenderTarget(target)
    renderer.render(scene, createCamera(three))
    renderer.setRenderTarget(null)
    target.depthTexture?.dispose()
    target.dispose()
    disposeTree(mesh)
  })
}
add('render-target-read-async', async (renderer) => {
  const target = new three.WebGLRenderTarget(4, 4)
  renderer.setRenderTarget(target)
  renderer.clear()
  renderer.setRenderTarget(null)
  await renderer.readRenderTargetPixelsAsync(target, 0, 0, 4, 4, new Uint8Array(64))
  target.dispose()
})
add('cube-camera', (renderer) => {
  const target = new three.WebGLCubeRenderTarget(16)
  const camera = new three.CubeCamera(0.1, 10, target)
  const mesh = createMesh()
  const scene = createLitScene().add(mesh)
  camera.update(renderer, scene)
  target.dispose()
  disposeTree(mesh)
})

const environments: Record<string, () => any> = { equirect: () => createEquirect(), cube: () => createCubeTexture() }
for (const [name, create] of Object.entries(environments)) {
  add(`environment-${name}`, (renderer) => {
    const texture = create()
    const mesh = createMesh({ metalness: 1 })
    const scene = new three.Scene().add(mesh)
    scene.environment = texture
    scene.background = texture
    renderer.render(scene, createCamera(three))
    texture.dispose()
    disposeTree(mesh)
  })
  add(`background-blur-${name}`, (renderer) => {
    const texture = create()
    const scene = new three.Scene()
    scene.background = texture
    scene.backgroundBlurriness = 0.5
    renderer.render(scene, createCamera(three))
    texture.dispose()
  })
  add(`env-map-basic-${name}`, (renderer) => {
    const envMap = create()
    const mesh = new three.Mesh(new three.BoxGeometry(), new three.MeshBasicMaterial({ envMap }))
    renderer.render(new three.Scene().add(mesh), createCamera(three))
    envMap.dispose()
    disposeTree(mesh)
  })
}
add('environment-cube-render-target', (renderer) => {
  const target = new three.WebGLCubeRenderTarget(16)
  const mesh = createMesh({ metalness: 1 })
  const scene = createLitScene().add(mesh)
  new three.CubeCamera(0.1, 10, target).update(renderer, scene)
  scene.environment = target.texture
  renderer.render(scene, createCamera(three))
  target.dispose()
  disposeTree(mesh)
})
add('pmrem-generator', (renderer) => {
  const generator = new three.PMREMGenerator(renderer)
  const texture = createEquirect()
  const targets = [generator.fromEquirectangular(texture), generator.fromScene(new three.Scene())]
  for (const target of targets) target.dispose()
  texture.dispose()
  generator.dispose()
})
add('texture-background', (renderer) => {
  const scene = new three.Scene()
  scene.background = createTexture()
  renderer.render(scene, createCamera(three))
  scene.background.dispose()
})
add('fog-tone-mapping-output', (renderer) => {
  const scene = createLitScene()
  scene.fog = new three.FogExp2('red')
  const mesh = createMesh()
  scene.add(mesh)
  renderer.toneMapping = three.ACESFilmicToneMapping
  renderer.render(scene, createCamera(three))
  renderer.toneMapping = three.NoToneMapping
  disposeTree(mesh)
})
add('compile-async', async (renderer) => {
  const mesh = createMesh()
  const scene = createLitScene().add(mesh)
  await renderer.compileAsync(scene, createCamera(three))
  disposeTree(mesh)
})
add('shader-error', (renderer) => {
  const { checkShaderErrors, onShaderError } = renderer.debug
  let errors = 0
  renderer.debug.onShaderError = () => errors++
  renderer.debug.checkShaderErrors = true
  const mesh = new three.Mesh(new three.BoxGeometry(), new three.ShaderMaterial({ fragmentShader: 'broken' }))
  renderer.render(new three.Scene().add(mesh), createCamera(three))
  Object.assign(renderer.debug, { checkShaderErrors, onShaderError })
  if (!errors) throw new Error('Expected a shader error')
  disposeTree(mesh)
})
add('material-changes', (renderer) => {
  const mesh = createMesh()
  const scene = createLitScene().add(mesh)
  const camera = createCamera(three)
  for (const change of [{ flatShading: true }, { vertexColors: true }, { transparent: true, side: three.DoubleSide }, { fog: false }]) {
    Object.assign(mesh.material, change)
    mesh.material.needsUpdate = true
    renderer.render(scene, camera)
  }
  disposeTree(mesh)
})
add('geometry-attributes-replaced', (renderer) => {
  const mesh = createMesh()
  const scene = createLitScene().add(mesh)
  const camera = createCamera(three)
  renderer.render(scene, camera)
  mesh.geometry.setAttribute('position', mesh.geometry.attributes.position.clone())
  renderer.render(scene, camera)
  disposeTree(mesh)
})
add('geometry-disposed-and-reused', (renderer) => {
  const mesh = createMesh()
  const scene = createLitScene().add(mesh)
  const camera = createCamera(three)
  for (let i = 0; i < 3; i++) {
    renderer.render(scene, camera)
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
})
add('multiple-scenes-viewports', (renderer) => {
  const mesh = createMesh()
  const scenes = [createLitScene().add(mesh), createLitScene()]
  renderer.setScissorTest(true)
  for (const [index, scene] of scenes.entries()) {
    renderer.setViewport(index * 32, 0, 32, 64)
    renderer.setScissor(index * 32, 0, 32, 64)
    renderer.render(scene, createCamera(three))
  }
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, 64, 64)
  disposeTree(mesh)
})
add('layers-raycast', (renderer) => {
  const mesh = createMesh()
  mesh.layers.set(1)
  const scene = createLitScene().add(mesh)
  const camera = createCamera(three)
  camera.layers.enable(1)
  renderer.render(scene, camera)
  const raycaster = new three.Raycaster()
  raycaster.layers.set(1)
  raycaster.setFromCamera(new three.Vector2(), camera)
  if (!raycaster.intersectObjects(scene.children).length) throw new Error('No intersection')
  disposeTree(mesh)
})
for (const [name, create] of Object.entries(objects)) {
  if (!/instanced-mesh|batched|skinned|sprite|points|line$/.test(name)) continue
  add(`raycast-${name}`, () => {
    const object = create()
    object.updateMatrixWorld()
    const camera = createCamera(three)
    camera.updateMatrixWorld()
    const raycaster = new three.Raycaster()
    raycaster.setFromCamera(new three.Vector2(), camera)
    raycaster.intersectObject(object)
    disposeTree(object)
  })
}
add('resize-pixel-ratio', (renderer) => {
  renderer.setPixelRatio(2)
  renderer.setSize(32, 32, false)
  renderer.setPixelRatio(1)
  renderer.setSize(64, 64, false)
})
add('copy-textures', (renderer) => {
  const source = createTexture()
  const target = createTexture()
  renderer.initTexture(target)
  renderer.copyTextureToTexture(source, target)
  source.dispose()
  target.dispose()
})
add('xr-controllers', (renderer) => {
  const { xr } = renderer
  xr.enabled = true
  for (const object of [xr.getController(0), xr.getControllerGrip(0), xr.getHand(0)]) {
    const listener = () => {}
    object.addEventListener('connected', listener)
    object.removeEventListener('connected', listener)
  }
  renderer.render(new three.Scene(), createCamera(three))
  xr.enabled = false
})
add('animation-loop', async (renderer) => {
  await new Promise<void>((resolve) => renderer.setAnimationLoop(() => resolve()))
  renderer.setAnimationLoop(null)
})

const createClip = () => new three.AnimationClip('move', 1, [new three.VectorKeyframeTrack('.position', [0, 1], [0, 0, 0, 1, 1, 1])])
add('animation-mixer', () => {
  const object = new three.Object3D()
  const mixer = new three.AnimationMixer(object)
  const clip = createClip()
  mixer.addEventListener('finished', () => {})
  mixer.clipAction(clip).setLoop(three.LoopOnce).play()
  for (let i = 0; i < 4; i++) mixer.update(0.5)
  mixer.stopAllAction()
  mixer.uncacheRoot(object)
})
scenarios['animation-long-lived-mixer'] = (() => {
  let mixer: any
  return {
    setup() {
      mixer = new three.AnimationMixer(new three.Object3D())
    },
    run() {
      const target = new three.Object3D()
      const clip = createClip()
      const action = mixer.clipAction(clip, target)
      action.fadeIn(0.5).play()
      mixer.update(0.7)
      action.stop()
      mixer.uncacheRoot(target)
      mixer.uncacheClip(clip)
    },
  }
})()
scenarios['animation-long-lived-mixer-crossfade'] = (() => {
  let mixer: any
  let actions: any[]
  return {
    setup() {
      mixer = new three.AnimationMixer(new three.Object3D())
      actions = [createClip(), createClip()].map((clip) => mixer.clipAction(clip).play())
    },
    run() {
      actions[0].crossFadeTo(actions[1], 0.1, true)
      mixer.update(0.2)
      actions[1].crossFadeTo(actions[0], 0.1, true)
      mixer.update(0.2)
      for (const action of actions) action.reset().play()
    },
  }
})()
scenarios['animation-object-group'] = {
  run() {
    const group = new three.AnimationObjectGroup(new three.Object3D(), new three.Object3D())
    const mixer = new three.AnimationMixer(group)
    mixer.clipAction(createClip()).play()
    mixer.update(0.1)
    // mixer.uncacheRoot(group) throws, a group has no root node
    mixer.stopAllAction()
    group.uncache(...group._objects)
  },
}
scenarios['add-remove-long-lived-scene'] = (() => {
  let scene: any
  return withSharedRenderer(
    () => three,
    (renderer) => {
      scene ??= createLitScene()
      const group = new three.Group().add(createMesh(), createSkinnedMesh(), createInstancedMesh())
      scene.add(group)
      renderer.render(scene, createCamera(three))
      scene.remove(group)
      disposeTree(group)
      renderer.render(scene, createCamera(three))
    },
  )
})()
const addLongLivedScene = (name: string, use: (scene: any, renderer: any) => void, createMaterial?: () => any) => {
  let scene: any
  let camera: any
  scenarios[`long-lived-scene-${name}`] = withSharedRenderer(
    () => three,
    (renderer) => {
      if (!scene) {
        scene = createLitScene().add(new three.Mesh(new three.BoxGeometry(), createMaterial?.() ?? new three.MeshStandardMaterial()))
        camera = createCamera(three)
      }
      use(scene, renderer)
      // Renders without the temporary object, so that the renderer can let go of it.
      renderer.render(scene, camera)
    },
  )
}
for (const [name, create] of Object.entries(lights)) {
  addLongLivedScene(`add-remove-${name}-light`, (scene, renderer) => {
    const light = create()
    scene.add(light)
    renderer.render(scene, createCamera(three))
    scene.remove(light)
    light.dispose()
  })
}
addLongLivedScene('new-camera', (scene, renderer) => renderer.render(scene, createCamera(three)))
addLongLivedScene(
  'new-camera-transmission',
  (scene, renderer) => renderer.render(scene, createCamera(three)),
  () => new three.MeshPhysicalMaterial({ transmission: 1, thickness: 1 }),
)
addLongLivedScene('replace-environment', (scene, renderer) => {
  scene.environment = createEquirect()
  renderer.render(scene, createCamera(three))
  scene.environment.dispose()
  scene.environment = null
})
addLongLivedScene('replace-material', (scene, renderer) => {
  const mesh = scene.children[1]
  mesh.material.dispose()
  mesh.material = new three.MeshPhongMaterial({ map: createTexture() })
  renderer.render(scene, createCamera(three))
  mesh.material.map.dispose()
  mesh.material.dispose()
  mesh.material = new three.MeshStandardMaterial()
})
scenarios['timer-page-visibility'] = {
  run() {
    const timer = new three.Timer()
    timer.connect(document)
    timer.update()
    timer.dispose()
  },
}
scenarios['audio'] = (() => {
  let camera: any
  return {
    setup() {
      camera = createCamera(three)
    },
    run() {
      const listener = new three.AudioListener()
      camera.add(listener)
      const sound = new three.PositionalAudio(listener)
      sound.setBuffer(listener.context.createBuffer(1, 100, 8000))
      sound.play()
      sound.stop()
      sound.disconnect()
      new three.AudioAnalyser(sound).getFrequencyData()
      camera.remove(listener)
      listener.gain.disconnect()
    },
  }
})()

const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
const loadFile = (loader: any, url: string, fail = false) =>
  new Promise<any>((resolve, reject) => {
    if (fail) loader.load(url, () => reject(new Error('Expected an error')), undefined, resolve)
    else loader.load(url, resolve, undefined, reject)
  })
const loaders: Record<string, [create: () => any, url: string]> = {
  file: [() => new three.FileLoader(), 'data:text/plain,a'],
  image: [() => new three.ImageLoader(), pixel],
  'image-bitmap': [() => new three.ImageBitmapLoader(), pixel],
  texture: [() => new three.TextureLoader(), pixel],
  cube: [() => new three.CubeTextureLoader(), pixel],
  object: [
    () => new three.ObjectLoader(),
    `data:application/json,${JSON.stringify({ metadata: { type: 'Object', version: 4.6 }, object: { type: 'Group' } })}`,
  ],
}
for (const [name, [create, url]] of Object.entries(loaders)) {
  const input: any = (value: string) => (name === 'cube' ? Array.from({ length: 6 }, () => value) : value)
  scenarios[`loader-${name}`] = {
    async run() {
      const loaded = await loadFile(create(), input(url))
      loaded.close?.()
      loaded.dispose?.()
    },
  }
  scenarios[`loader-${name}-fails`] = {
    async run() {
      await loadFile(create(), input('/missing'), true)
    },
  }
  scenarios[`loader-${name}-aborted`] = {
    async run() {
      const manager = new three.LoadingManager()
      const loader = create()
      loader.manager = manager
      const settled = new Promise((resolve) => loader.load(input('/bundle.js'), resolve, undefined, resolve))
      loader.abort?.()
      manager.abort()
      await Promise.race([settled, frame().then(frame)])
    },
  }
}
scenarios['loader-same-file-twice'] = {
  async run() {
    await Promise.all([
      loadFile(new three.FileLoader(), '/bundle.js.map?shared'),
      loadFile(new three.FileLoader(), '/bundle.js.map?shared'),
    ])
  },
}
scenarios['loading-manager'] = {
  async run() {
    const manager = new three.LoadingManager()
    manager.setURLModifier((url: string) => url)
    manager.addHandler(/\.txt$/, new three.FileLoader())
    const done = new Promise<void>((resolve) => {
      manager.onLoad = resolve
    })
    new three.FileLoader(manager).load(pixel)
    await done
    manager.removeHandler(/\.txt$/)
  },
}
scenarios['object-loader-round-trip'] = {
  async run() {
    const mesh = createMesh()
    const restored = await new three.ObjectLoader().parseAsync(createLitScene().add(mesh).toJSON())
    disposeTree(restored)
    disposeTree(mesh)
  },
}

// Everything below creates a renderer per cycle.
const addRenderer = (name: string, use: (renderer: any) => unknown, options: any = {}) => {
  scenarios[`renderer-${name}`] = {
    async run() {
      const renderer = createRenderer(three, options)
      await use(renderer)
      disposeRenderer(renderer)
    },
  }
}
const renderAndDispose = (renderer: any) => {
  const mesh = createMesh()
  renderer.render(createLitScene().add(mesh), createCamera(three))
  disposeTree(mesh)
}
addRenderer('create-dispose', renderAndDispose)
addRenderer('dispose-unused', () => {})
addRenderer('antialias', renderAndDispose, { antialias: true, alpha: true, preserveDrawingBuffer: true, stencil: true })
addRenderer('reversed-depth', renderAndDispose, { reversedDepthBuffer: true, logarithmicDepthBuffer: true })
addRenderer('animation-loop-running', async (renderer) => {
  await new Promise<void>((resolve) => renderer.setAnimationLoop(() => resolve()))
})
addRenderer('scene-not-disposed', (renderer) => {
  renderer.shadowMap.enabled = true
  const scene = createLitScene().add(createMesh(), createSkinnedMesh(), createInstancedMesh(), createMorphMesh())
  scene.children[0].castShadow = true
  renderer.render(scene, createCamera(three))
})
addRenderer('context-lost-before-dispose', async (renderer) => {
  renderAndDispose(renderer)
  const lost = new Promise((resolve) => renderer.domElement.addEventListener('webglcontextlost', resolve, { once: true }))
  renderer.forceContextLoss()
  await lost
})
addRenderer('context-restored', async (renderer) => {
  const next = (type: string) => new Promise((resolve) => renderer.domElement.addEventListener(type, resolve, { once: true }))
  const lost = next('webglcontextlost')
  renderer.forceContextLoss()
  await lost
  // the context can only be restored once the event has been dispatched completely
  await frame()
  const restored = next('webglcontextrestored')
  renderer.forceContextRestore()
  await restored
  renderAndDispose(renderer)
})
addRenderer('pmrem-area-light', (renderer) => {
  const texture = createEquirect()
  const mesh = createMesh()
  const scene = new three.Scene().add(mesh, new three.RectAreaLight())
  scene.environment = texture
  renderer.render(scene, createCamera(three))
  texture.dispose()
  disposeTree(mesh)
})
scenarios['renderer-reuses-canvas'] = (() => {
  let canvas: HTMLCanvasElement
  return {
    setup() {
      canvas = document.createElement('canvas')
    },
    run() {
      const renderer = new three.WebGLRenderer({ canvas })
      renderAndDispose(renderer)
      renderer.dispose()
    },
  }
})()

// Assets that an application keeps while renderers come and go, such as a cached model.
const keptAssets: Record<string, () => any> = {
  geometry: () => {
    const geometry = new three.BoxGeometry()
    return (scene: any) => {
      const mesh = new three.Mesh(geometry, new three.MeshBasicMaterial())
      scene.add(mesh)
      return () => mesh.material.dispose()
    }
  },
  material: () => {
    const material = new three.MeshBasicMaterial()
    return (scene: any) => {
      const mesh = new three.Mesh(new three.BoxGeometry(), material)
      scene.add(mesh)
      return () => mesh.geometry.dispose()
    }
  },
  texture: () => {
    const map = createTexture()
    return (scene: any) => {
      const mesh = new three.Mesh(new three.BoxGeometry(), new three.MeshBasicMaterial({ map }))
      scene.add(mesh)
      return () => disposeTree(mesh)
    }
  },
  sprite: () => (scene: any) => {
    const sprite = new three.Sprite(new three.SpriteMaterial())
    scene.add(sprite)
    return () => sprite.material.dispose()
  },
  'instanced-mesh': () => {
    const mesh = createInstancedMesh()
    return (scene: any) => {
      mesh.material = new three.MeshBasicMaterial()
      scene.add(mesh)
      return () => mesh.material.dispose()
    }
  },
  'morph-geometry': () => {
    const { geometry } = createMorphMesh()
    return (scene: any) => {
      const mesh = new three.Mesh(geometry, new three.MeshBasicMaterial())
      mesh.morphTargetInfluences[0] = 0.5
      scene.add(mesh)
      return () => mesh.material.dispose()
    }
  },
  environment: () => {
    const texture = createEquirect()
    return (scene: any) => {
      const mesh = createMesh()
      scene.add(mesh)
      scene.environment = texture
      return () => disposeTree(mesh)
    }
  },
  'background-blur': () => {
    const texture = createEquirect()
    return (scene: any) => {
      scene.background = texture
      scene.backgroundBlurriness = 0.5
      return () => {}
    }
  },
  'env-map-basic': () => {
    const envMap = createEquirect()
    return (scene: any) => {
      const mesh = new three.Mesh(new three.BoxGeometry(), new three.MeshBasicMaterial({ envMap }))
      scene.add(mesh)
      return () => disposeTree(mesh)
    }
  },
  'uniforms-group': () => {
    const group = new three.UniformsGroup()
    group.setName('Settings')
    group.add(new three.Uniform(new three.Vector4(1, 0, 0, 1)))
    return (scene: any) => {
      const material = materials['raw-shader-uniforms-group']()
      material.uniformsGroups[0].dispose()
      material.uniformsGroups = [group]
      const mesh = new three.Mesh(new three.BoxGeometry(), material)
      scene.add(mesh)
      return () => disposeTree(mesh)
    }
  },
}
for (const [name, create] of Object.entries(keptAssets)) {
  let use: (scene: any) => () => void
  scenarios[`renderer-with-kept-${name}`] = {
    setup() {
      use = create()
    },
    run() {
      const renderer = createRenderer(three)
      const scene = createLitScene()
      const dispose = use(scene)
      renderer.render(scene, createCamera(three))
      dispose()
      scene.clear()
      disposeRenderer(renderer)
    },
  }
}
