import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

export const runtimes = ['node', 'bun']

const file = join(process.cwd(), 'module.cjs')
const require = createRequire(file)

export const setup = () => writeFileSync(file, 'module.exports = function requiredFunction() {}')

// Hot reload pattern: the module leaves the cache before it is required again.
export const run = () => {
  require(file)
  delete require.cache[file]
}
