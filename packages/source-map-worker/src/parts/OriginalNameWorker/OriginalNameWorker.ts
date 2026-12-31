import { NodeWorkerRpcParent } from '@lvce-editor/rpc'
import { getOriginalNameWorkerPath } from '../OriginalNameWorkerPath/OriginalNameWorkerPath.ts'

const create = async () => {
  const rpc = await NodeWorkerRpcParent.create({
    commandMap: {},
    path: getOriginalNameWorkerPath(),
  })
  return {
    invoke(method: string, ...params: readonly any[]): Promise<any> {
      return rpc.invoke(method, ...params)
    },
  }
}

let workerPromise: ReturnType<typeof create> | undefined

/**
 * Returns the same worker for all source maps, since loading the parser takes longer than resolving the names.
 * The worker is terminated together with the source map worker.
 */
export const getOrCreate = async (): ReturnType<typeof create> => {
  workerPromise ??= create()
  try {
    return await workerPromise
  } catch (error) {
    workerPromise = undefined
    throw error
  }
}
