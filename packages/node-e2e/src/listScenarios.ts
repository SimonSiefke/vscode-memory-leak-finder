import { readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ScenarioRef } from './types.ts'

const scenariosPath = resolve(import.meta.dirname, '../scenarios')

export const listScenarios = async (): Promise<readonly ScenarioRef[]> => {
  const list = async (folder: string) =>
    (await readdir(join(scenariosPath, folder))).filter((file) => file.endsWith('.ts')).map((file) => join(folder, file))
  const files = [...(await list('')), ...(await list('npm')), ...(await list('browser'))].toSorted()
  const lists = await Promise.all(
    files.map(async (file): Promise<readonly ScenarioRef[]> => {
      const path = join(scenariosPath, file)
      const base = file.slice(0, -3).replace(/^(npm|browser)[\\/]/, 'npm-')
      const { imports, packages, scenarios } = await import(pathToFileURL(path).href)
      const shared = { path, browser: dirname(path) === join(scenariosPath, 'browser'), imports, packages }
      return scenarios ? Object.keys(scenarios).map((key) => ({ ...shared, name: `${base}/${key}`, key })) : [{ ...shared, name: base }]
    }),
  )
  return lists.flat()
}
