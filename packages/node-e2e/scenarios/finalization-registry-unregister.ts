const target = {}
const registry = new FinalizationRegistry(() => {})
export const run = () => {
  const token = {}
  registry.register(target, { payload: new Array(2048).fill(1) }, token)
  registry.unregister(token)
}
