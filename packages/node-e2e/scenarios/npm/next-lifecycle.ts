import type { Scenario } from '../../src/types.ts'
import { createFixture, loadNext, packages, read, start } from './next.ts'

export { packages }

// Separate from the other scenarios, because closing one app breaks the App Router of all apps in the process.
let dir: string
export const load = async (importPackage: (name: string) => Promise<any>) => {
  dir = await createFixture('built', true)
  await loadNext(importPackage, 'production')
}

export const scenarios: Record<string, Scenario> = {
  'create-close': {
    async run() {
      const { stop } = await start(dir, false)
      await stop()
    },
  },
  'create-request-close': {
    async run() {
      const { port, stop } = await start(dir, false)
      await read('/legacy', 200, {}, port)
      await read('/image.svg', 200, {}, port)
      await stop()
    },
  },
}
