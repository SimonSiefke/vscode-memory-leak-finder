export const packages = {}

const canvases: (HTMLCanvasElement | OffscreenCanvas)[] = []
const allocate = () => {
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 32
  canvas.getContext('2d')?.fillRect(0, 0, 1, 1)
  const offscreen = new OffscreenCanvas(16, 16)
  offscreen.getContext('2d')?.fillRect(0, 0, 1, 1)
  return [canvas, offscreen]
}
export const scenarios = {
  retain: { run: () => canvases.push(...allocate()) },
  release: {
    run: () => {
      for (const canvas of allocate()) canvas.width = 0
    },
  },
}
