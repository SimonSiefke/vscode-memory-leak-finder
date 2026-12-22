import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ScenarioRef } from './types.ts'

const scenariosPath = resolve(import.meta.dirname, '../scenarios')

export const listScenarios = async (): Promise<readonly ScenarioRef[]> => {
  const files = (await readdir(scenariosPath)).filter((file) => file.endsWith('.ts')).toSorted()
  const lists = await Promise.all(
    files.map(async (file): Promise<readonly ScenarioRef[]> => {
      const path = join(scenariosPath, file)
      const base = file.slice(0, -3)
      const { scenarios } = await import(pathToFileURL(path).href)
      return scenarios ? Object.keys(scenarios).map((key) => ({ name: `${base}/${key}`, path, key })) : [{ name: base, path }]
    }),
  )
  return lists.flat()
}
