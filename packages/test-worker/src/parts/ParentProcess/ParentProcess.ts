const state = {
  /**
   * @type {any}
   */
  rpc: undefined as any,
}

export const setRpc = (rpc: any): void => {
  state.rpc = rpc
}
