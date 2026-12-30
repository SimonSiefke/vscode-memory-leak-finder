export const packages = {}

let gl: WebGL2RenderingContext
const buffers: WebGLBuffer[] = []
const setup = () => {
  const context = document.createElement('canvas').getContext('webgl2')
  if (!context) throw new Error('WebGL2 is unavailable')
  gl = context
}
const allocate = () => {
  const buffer = gl.createBuffer()
  if (!buffer) throw new Error('Could not allocate a buffer')
  buffers.push(buffer)
  return buffer
}
export const scenarios = {
  retain: { setup, run: allocate },
  release: { setup, run: () => gl.deleteBuffer(allocate()) },
}
