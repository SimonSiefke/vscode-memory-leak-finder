import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const file = resolve('reload.mjs')
let version = 0
export const setup = () => writeFileSync(file, 'export default 1')

// Every URL imports another instance of the same source.
export const run = async () => {
  await import(`${pathToFileURL(file).href}?version=${++version}#reload`)
}
