import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'

export const parseUserStrings = async (path: string): Promise<number> => {
  const snapshot: any = await prepareHeapSnapshot(path, {
    parseStrings: true,
  })
  const { strings } = snapshot
  return strings.length
}
