// Every race settles but the loser keeps another pair of handlers.
const pending = new Promise(() => {})
export const run = () => Promise.race([pending, 0])
