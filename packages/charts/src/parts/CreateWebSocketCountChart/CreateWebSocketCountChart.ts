import * as GetWebSocketCountData from '../GetWebSocketCountData/GetWebSocketCountData.ts'

export const name = 'web-socket-count'

export const getData = (basePath: string): Promise<any[]> => GetWebSocketCountData.getWebSocketCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'WebSocket Count',
})
