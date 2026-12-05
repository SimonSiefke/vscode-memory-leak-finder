import * as GetAudioContextCountData from '../GetAudioContextCountData/GetAudioContextCountData.ts'

export const name = 'audio-context-count'

export const getData = (basePath: string): Promise<any[]> => GetAudioContextCountData.getAudioContextCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Index',
  y: 'count',
  yLabel: 'Audio Context Count',
})
