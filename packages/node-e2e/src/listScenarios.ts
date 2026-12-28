import { readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Runtime, ScenarioRef } from './types.ts'

const scenariosPath = resolve(import.meta.dirname, '../scenarios')

const defaultRuntimes: readonly Runtime[] = ['node']

// Bun scenarios keep their prefix, so that their names don't collide with the shared ones.
const getBaseName = (file: string): string =>
  file
    .slice(0, -3)
    .replace(/^browser[\\/]control-/, 'control-')
    .replace(/^(npm|browser)[\\/]/, 'npm-')
    .replace(/^bun[\\/]/, 'bun-')

export const listScenarios = async (): Promise<readonly ScenarioRef[]> => {
  const list = async (folder: string) =>
    (await readdir(join(scenariosPath, folder))).filter((file) => file.endsWith('.ts')).map((file) => join(folder, file))
  const files = [...(await list('')), ...(await list('bun')), ...(await list('npm')), ...(await list('browser'))].toSorted()
  const lists = await Promise.all(
    files.map(async (file): Promise<readonly ScenarioRef[]> => {
      const path = join(scenariosPath, file)
      const base = getBaseName(file)
      const { imports, nodeOnly = [], packages, runtimes = defaultRuntimes, scenarios } = await import(pathToFileURL(path).href)
      const shared = { path, browser: dirname(path) === join(scenariosPath, 'browser'), imports, packages }
      if (!scenarios) return [{ ...shared, name: base, runtimes }]
      const unknown = nodeOnly.filter((key: string) => !Object.hasOwn(scenarios, key))
      if (unknown.length) throw new Error(`${file}: nodeOnly contains unknown scenarios: ${unknown.join(', ')}`)
      return Object.keys(scenarios).map((key) => ({
        ...shared,
        name: `${base}/${key}`,
        key,
        runtimes: nodeOnly.includes(key) ? defaultRuntimes : runtimes,
      }))
    }),
  )
  return lists.flat()
}
