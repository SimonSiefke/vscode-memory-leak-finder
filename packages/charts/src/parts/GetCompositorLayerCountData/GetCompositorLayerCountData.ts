import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getCompositorLayerCountData = (basePath: string) => {
  return GetCountData.getCountData('compositor-layer-count', 'compositorLayerCount', basePath)
}
