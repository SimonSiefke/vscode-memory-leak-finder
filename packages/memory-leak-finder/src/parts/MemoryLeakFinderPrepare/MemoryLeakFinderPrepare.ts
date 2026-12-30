import * as EnsureConnected from '../EnsureConnected/EnsureConnected.ts'

export const prepare = async (connectionId: number): Promise<boolean | { connectionClosed: true }> => {
  const state = await EnsureConnected.ensureConnected(connectionId)
  if (state.rpc.connectionClosed?.()) {
    return { connectionClosed: true }
  }
  return (await state.measure.prepare?.()) || false
}
