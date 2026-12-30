import vm from 'node:vm'

export const runtimes = ['node', 'bun']

export const run = () => {
  try {
    vm.runInNewContext('while (true) {}', {}, { timeout: 5, breakOnSigint: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw error
  }
}
