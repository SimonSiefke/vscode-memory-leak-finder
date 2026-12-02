import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getWebSocketCountData = (basePath: string) => {
  return GetCountData.getCountData('web-socket-count', 'webSocketCount', basePath)
}
