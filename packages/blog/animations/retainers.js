// Scene for site/public/retainers-*.mp4. Run render.mjs to create the videos.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { cycles, duration, starts, warmup } from '/cycles.js'

const dark = new URLSearchParams(location.search).get('theme') === 'dark'
const colors = dark
  ? { background: '#191d1a', leak: '#e76624', ok: '#338ced', quiet: '#8b958d' }
  : { background: '#f8f6f1', leak: '#cf5a17', ok: '#257de0', quiet: '#8f8d84' }
const width = 1360
const height = 1000
const kept = 5

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
renderer.setSize(width, height, false)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.NoToneMapping
const scene = new THREE.Scene()
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = dark ? 0.32 : 0.5
const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100)
camera.position.set(0, 1.6, 15.5)
camera.lookAt(0.35, -0.1, 0)

const sun = new THREE.DirectionalLight('#ffffff', dark ? 1.6 : 1.45)
sun.position.set(-5, 9, 8)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.radius = 5
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { bottom: -7, left: -7, right: 7, top: 7 })
sun.shadow.camera.updateProjectionMatrix()
scene.add(sun)

const material = (color) =>
  new THREE.MeshPhysicalMaterial({ clearcoat: 0.7, clearcoatRoughness: 0.25, color, metalness: 0, roughness: 0.45 })
const materials = { leak: material(colors.leak), ok: material(colors.ok), quiet: material(colors.quiet) }
const sphere = new THREE.SphereGeometry(1, 48, 32)
const ball = (radius, kind, parent) => {
  const mesh = new THREE.Mesh(sphere, materials[kind])
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.userData.radius = radius
  parent.add(mesh)
  return mesh
}

const clamp = (t) => Math.max(0, Math.min(1, t))
const out = (t) => 1 - (1 - clamp(t)) ** 3
const pop = (t) => {
  const x = clamp(t) - 1
  return t <= 0 ? 0 : 1 + 2.4 * x ** 3 + 1.4 * x ** 2
}
const resize = (mesh, scale) => {
  mesh.visible = scale > 0.001
  mesh.scale.setScalar(Math.max(0.001, scale * mesh.userData.radius))
}

// window holds each listener, and each listener holds its preview.
const graph = new THREE.Group()
graph.position.set(-0.75, 0, 0)
scene.add(graph)
const center = ball(0.62, 'quiet', graph)
const golden = Math.PI * (3 - Math.sqrt(5))
const previews = Array.from({ length: cycles }, (_, i) => {
  const kind = i < warmup ? 'ok' : 'leak'
  // 9 has no common factor with 22, so that neighbors do not appear one after the other.
  const place = (i * 9) % cycles
  const y = 1 - ((place + 0.5) / cycles) * 2
  const ring = Math.sqrt(1 - y * y)
  const direction = new THREE.Vector3(Math.cos(place * golden) * ring, y, Math.sin(place * golden) * ring)
  const side = new THREE.Vector3(0.3, 1, 0.2).cross(direction).normalize()
  const end = direction.clone().multiplyScalar(3.25 + (i % 3) * 0.22)
  const strands = [-1, 1].map((sign) => {
    const middle = direction
      .clone()
      .multiplyScalar(2.05)
      .addScaledVector(side, sign * 0.36)
    const curve = new THREE.CatmullRomCurve3([direction.clone().multiplyScalar(0.5), middle, end])
    const geometry = new THREE.TubeGeometry(curve, 48, 0.026, 8)
    const tube = new THREE.Mesh(geometry, materials[kind])
    tube.castShadow = true
    graph.add(tube)
    const listener = ball(0.125, kind, graph)
    listener.position.copy(middle)
    return { geometry, listener, tube }
  })
  const preview = ball(0.33, kind, graph)
  preview.position.copy(end)
  return { preview, strands }
})

// recentFiles holds the last five entries.
const list = new THREE.Group()
list.position.set(5, -2.25, 0)
list.rotation.x = 0.35
scene.add(list)
const listCenter = ball(0.3, 'quiet', list)
const files = Array.from({ length: cycles }, (_, i) => {
  const kind = i < warmup ? 'ok' : 'leak'
  const angle = ((i % kept) / kept) * Math.PI * 2 + Math.PI / 2
  const direction = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0)
  const geometry = new THREE.TubeGeometry(
    new THREE.LineCurve3(direction.clone().multiplyScalar(0.25), direction.clone().multiplyScalar(0.9)),
    12,
    0.026,
    8,
  )
  const tube = new THREE.Mesh(geometry, materials[kind])
  list.add(tube)
  return { direction, file: ball(0.2, kind, list), geometry, tube }
})
const grow = (geometry, tube, t) => {
  const { count } = geometry.index
  tube.visible = t > 0
  geometry.setDrawRange(0, Math.floor((count * clamp(t)) / 48) * 48)
}

const update = (time) => {
  // Everything shrinks at the end, so that the loop has no cut.
  const leaving = 1 - out((time - duration + 0.45) / 0.45) ** 2
  graph.rotation.set(0.12, -0.5 + time * 0.16, 0)
  list.rotation.z = time * 0.1
  resize(center, leaving)
  resize(listCenter, leaving)
  for (const [i, { preview, strands }] of previews.entries()) {
    const age = time - starts[i]
    resize(preview, pop(age / 0.45) * leaving)
    for (const [j, { geometry, listener, tube }] of strands.entries()) {
      const strandAge = age - 0.15 - j * 0.08
      grow(geometry, tube, leaving < 1 ? leaving : out(strandAge / 0.4))
      resize(listener, pop((strandAge - 0.1) / 0.35) * leaving)
    }
  }
  for (const [i, { direction, file, geometry, tube }] of files.entries()) {
    const age = time - starts[i]
    const end = starts[i + kept]
    const gone = i + kept < cycles ? time - end : -1
    const distance = 0.95 + (gone > 0 ? out(gone / 0.6) * 0.9 : 0)
    file.position.copy(direction).multiplyScalar(distance)
    resize(file, pop(age / 0.4) * (gone > 0 ? 1 - out(gone / 0.6) : 1) * leaving)
    grow(geometry, tube, gone > 0 ? 0 : Math.min(leaving, out(age / 0.3)))
  }
}

const canvas = document.createElement('canvas')
canvas.width = width
canvas.height = height
document.body.append(canvas)
const context = canvas.getContext('2d')

// Draws the frame on the background color of the page.
globalThis.drawFrame = (time) => {
  update(time)
  renderer.render(scene, camera)
  context.fillStyle = colors.background
  context.fillRect(0, 0, width, height)
  context.drawImage(renderer.domElement, 0, 0)
  return canvas.toDataURL('image/jpeg', 0.96)
}
globalThis.videoDuration = duration
