import * as GetAnimationCountData from '../GetAnimationCountData/GetAnimationCountData.ts'

export const name = 'animation-count'

export const getData = (basePath: string): Promise<any[]> => GetAnimationCountData.getAnimationCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'Animation Count',
})
