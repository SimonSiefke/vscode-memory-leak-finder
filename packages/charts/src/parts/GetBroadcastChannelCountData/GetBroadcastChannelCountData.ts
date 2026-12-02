import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getBroadcastChannelCountData = (basePath: string) => {
  return GetCountData.getCountData('broadcast-channel-count', 'broadcastChannelCount', basePath)
}
