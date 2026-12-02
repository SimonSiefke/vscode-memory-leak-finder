import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getRequireCacheCountData = (basePath: string) => {
  return GetCountData.getCountData('require-cache-count', 'requireCacheCount', basePath)
}
