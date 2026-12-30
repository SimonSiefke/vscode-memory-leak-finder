import * as GetCompositorLayerCountData from '../GetCompositorLayerCountData/GetCompositorLayerCountData.ts'

export const name = 'compositor-layer-count'

export const getData = (basePath: string): Promise<any[]> => GetCompositorLayerCountData.getCompositorLayerCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'Compositor Layer Count',
})
