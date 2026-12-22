import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

export const run = () => {
  try {
    require('./does-not-exist.cjs')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error
  }
}
