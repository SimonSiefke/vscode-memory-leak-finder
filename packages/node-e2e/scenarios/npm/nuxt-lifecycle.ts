import { noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createFixture, packages } from './nuxt.ts'

export { packages }

// Separate from the other scenarios, because a loaded production build shares its global context with @nuxt/kit.
let kit: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  console.error = noop
  console.warn = noop
  Object.assign(process.env, { NODE_ENV: 'production', NUXT_TELEMETRY_DISABLED: '1' })
  kit = await importPackage('@nuxt/kit')
}

const lifecycle = (name: string, dev: boolean, build: boolean): Scenario => {
  let cwd: string
  return {
    async setup() {
      cwd = await createFixture(name, false)
    },
    async run() {
      const nuxt = await kit.loadNuxt({
        cwd,
        dev,
        overrides: { logLevel: 'silent', nitro: { minify: false }, vite: { build: { minify: false } } },
      })
      if (build) await kit.buildNuxt(nuxt)
      await nuxt.close()
    },
  }
}
export const scenarios: Record<string, Scenario> = {
  'load-close-production': lifecycle('load-false', false, false),
  'load-close-dev': lifecycle('load-true', true, false),
  'build-close': lifecycle('build', false, true),
}
