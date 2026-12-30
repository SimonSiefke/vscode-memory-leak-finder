import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getClosureCountData = (basePath: string) => {
  return GetCountData.getCountData('closure-count', 'closureCount', basePath)
}
