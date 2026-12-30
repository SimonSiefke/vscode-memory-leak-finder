import vm from 'node:vm'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const context = vm.createContext({ value: 1 })
  vm.runInContext('globalThis.fn = () => value; fn()', context)
  new vm.Script('2 + 2', { importModuleDynamically: async () => ({}) as any }).runInThisContext()
  vm.compileFunction('return 1')()
}
