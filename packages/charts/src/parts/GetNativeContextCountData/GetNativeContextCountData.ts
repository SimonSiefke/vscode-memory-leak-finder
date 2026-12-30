import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getNativeContextCountData = (basePath: string) => {
  return GetCountData.getCountData('native-context-count', 'nativeContextCount', basePath)
}
