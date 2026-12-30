import * as GetAdoptedStyleSheetCountData from '../GetAdoptedStyleSheetCountData/GetAdoptedStyleSheetCountData.ts'

export const name = 'adopted-style-sheet-count'

export const getData = (basePath: string): Promise<any[]> => GetAdoptedStyleSheetCountData.getAdoptedStyleSheetCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'Adopted Style Sheet Count',
})
