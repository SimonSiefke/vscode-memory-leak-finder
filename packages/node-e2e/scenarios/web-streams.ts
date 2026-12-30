export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const run = async () => {
  const source = new ReadableStream({
    start(controller) {
      controller.enqueue('a')
      controller.enqueue('b')
      controller.close()
    },
  })
  const [left, right] = source.tee()
  await Promise.all([
    left.pipeThrough(new TransformStream(), { signal }).pipeTo(new WritableStream(), { signal }),
    right.getReader().cancel(),
  ])
}
