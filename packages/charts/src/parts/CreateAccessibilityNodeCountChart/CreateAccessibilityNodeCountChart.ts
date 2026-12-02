import * as GetAccessibilityNodeCountData from '../GetAccessibilityNodeCountData/GetAccessibilityNodeCountData.ts'

export const name = 'accessibility-node-count'

export const getData = (basePath: string): Promise<any[]> => GetAccessibilityNodeCountData.getAccessibilityNodeCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'Accessibility Node Count',
})
