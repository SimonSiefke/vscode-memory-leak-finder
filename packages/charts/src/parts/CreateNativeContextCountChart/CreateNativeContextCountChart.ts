import * as GetNativeContextCountData from '../GetNativeContextCountData/GetNativeContextCountData.ts'

export const name = 'native-context-count'

export const getData = (basePath: string): Promise<any[]> => GetNativeContextCountData.getNativeContextCountData(basePath)

export const createChart = (): { x: string; xLabel: string; y: string; yLabel: string } => {
  return {
    x: 'index',
    xLabel: 'Index',
    y: 'count',
    yLabel: 'Native Context Count',
  }
}
