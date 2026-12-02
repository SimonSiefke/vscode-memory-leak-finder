import * as GetBroadcastChannelCountData from '../GetBroadcastChannelCountData/GetBroadcastChannelCountData.ts'

export const name = 'broadcast-channel-count'

export const getData = (basePath: string): Promise<any[]> => GetBroadcastChannelCountData.getBroadcastChannelCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'Broadcast Channel Count',
})
