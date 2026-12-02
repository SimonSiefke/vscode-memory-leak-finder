import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getAccessibilityNodeCountData = (basePath: string) => {
  return GetCountData.getCountData('accessibility-node-count', 'accessibilityNodeCount', basePath)
}
