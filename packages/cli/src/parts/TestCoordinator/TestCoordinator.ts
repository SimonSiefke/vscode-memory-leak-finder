import { NodeWorkerRpcParent, type Rpc } from '@lvce-editor/rpc'
import * as CommandMapRef from '../CommandMapRef/CommandMapRef.ts'
import * as GetTestCoordinatorUrl from '../GetTestCoordinatorUrl/GetTestCoordinatorUrl.ts'

export const listen = async (): Promise<Rpc> => {
  const url = GetTestCoordinatorUrl.getTestCoordinatorUrl()
  const rpc = await NodeWorkerRpcParent.create({
    commandMap: CommandMapRef.commandMapRef,
    // @ts-expect-error
    name: 'Test Coordinator',
    path: url,
    ref: false,
  })
  return rpc
}
