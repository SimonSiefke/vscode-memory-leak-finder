// The same target stays alive. Each registration retains a fresh payload.
const target = {}
const registry = new FinalizationRegistry(() => {})
export const run = () => registry.register(target, { payload: new Array(2048).fill(1) })
