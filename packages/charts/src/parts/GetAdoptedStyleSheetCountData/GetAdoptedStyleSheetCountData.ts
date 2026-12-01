import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getAdoptedStyleSheetCountData = (basePath: string) => {
  return GetCountData.getCountData('adopted-style-sheet-count', 'adoptedStyleSheetCount', basePath)
}
