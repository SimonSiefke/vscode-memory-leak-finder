import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getAudioContextCountData = (basePath: string) => {
  return GetCountData.getCountData('audio-context-count', 'audioContextCount', basePath)
}
