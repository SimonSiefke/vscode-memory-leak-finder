export const packages = {}

const handles = new Set<number>()
const loop = () => {
  let handle = requestAnimationFrame(function tick() {
    handles.delete(handle)
    handle = requestAnimationFrame(tick)
    handles.add(handle)
  })
  handles.add(handle)
}
const teardown = () => {
  for (const handle of handles) cancelAnimationFrame(handle)
  handles.clear()
}
export const scenarios = {
  retain: { run: loop, teardown },
  release: {
    run: () => {
      cancelAnimationFrame(requestAnimationFrame(() => {}))
    },
  },
}
