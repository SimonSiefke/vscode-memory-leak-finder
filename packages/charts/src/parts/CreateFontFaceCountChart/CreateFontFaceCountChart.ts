import * as GetFontFaceCountData from '../GetFontFaceCountData/GetFontFaceCountData.ts'

export const name = 'font-face-count'

export const getData = (basePath: string): Promise<any[]> => GetFontFaceCountData.getFontFaceCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'Font Face Count',
})
