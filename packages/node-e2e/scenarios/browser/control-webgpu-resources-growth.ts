export const packages = {}

declare const GPUBufferUsage: { readonly COPY_DST: number }
let device: GPUDevice
const buffers: GPUBuffer[] = []
const setup = async () => {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('No WebGPU adapter available')
  device = await adapter.requestDevice()
}
const allocate = () => {
  const buffer = device.createBuffer({ size: 1024, usage: GPUBufferUsage.COPY_DST })
  buffers.push(buffer)
  return buffer
}
export const scenarios = {
  retain: { setup, run: allocate },
  release: { setup, run: () => allocate().destroy() },
}
