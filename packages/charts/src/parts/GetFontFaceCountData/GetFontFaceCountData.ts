import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getFontFaceCountData = (basePath: string) => {
  return GetCountData.getCountData('font-face-count', 'fontFaceCount', basePath)
}
