import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import * as ReadJson from '../ReadJson/ReadJson.ts'

export const getIdleCallbackCountData = async (basePath: string): Promise<any[]> => {
  const resultsPath = join(basePath, 'idle-callback-count')
  if (!existsSync(resultsPath)) {
    return []
  }

  const dirents = await readdir(resultsPath)
  const allData: any[] = []
  for (const [index, dirent] of dirents.toSorted().entries()) {
    const absolutePath = join(resultsPath, dirent)
    const data = await ReadJson.readJson(absolutePath)
    allData.push({
      count: data.idleCallbackCount?.pending || 0,
      index,
      name: dirent,
    })
  }
  return allData
}
