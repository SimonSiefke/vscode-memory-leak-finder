import * as GetClosureCountData from '../GetClosureCountData/GetClosureCountData.ts'

export const name = 'closure-count'

export const getData = (basePath: string): Promise<any[]> => GetClosureCountData.getClosureCountData(basePath)

export const createChart = (): { x: string; xLabel: string; y: string; yLabel: string } => {
  return {
    x: 'index',
    xLabel: 'Index',
    y: 'count',
    yLabel: 'Closure Count',
  }
}
