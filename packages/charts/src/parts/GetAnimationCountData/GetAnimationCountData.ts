import * as GetCountData from '../GetCountData/GetCountData.ts'

export const getAnimationCountData = (basePath: string) => {
  return GetCountData.getCountData('animation-count', 'animationCount', basePath)
}
