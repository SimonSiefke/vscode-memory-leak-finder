import * as GetIdleCallbackCountData from '../GetIdleCallbackCountData/GetIdleCallbackCountData.ts'

export const name = 'idle-callback-count'

export const getData = (basePath: string): Promise<any[]> => GetIdleCallbackCountData.getIdleCallbackCountData(basePath)

export const createChart = () => ({
  x: 'index',
  xLabel: 'Frontend Test',
  y: 'count',
  yLabel: 'Pending Idle Callbacks',
})
