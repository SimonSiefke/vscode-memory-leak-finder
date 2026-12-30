export const runtimes = ['node', 'bun']

export const run = async () => {
  const specifier = './does-not-exist.mjs'
  await import(specifier).catch((error) => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
  })
}
