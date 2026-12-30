import * as GetRequireCacheCountData from '../GetRequireCacheCountData/GetRequireCacheCountData.ts'

export const name = 'require-cache-count'

export const getData = (basePath: string): Promise<any[]> => GetRequireCacheCountData.getRequireCacheCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'Require Cache Count',
})
