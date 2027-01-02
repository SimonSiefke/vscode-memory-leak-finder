// Utility processes ignore --require and --import in execArgv, and packaged
// apps ignore most of NODE_OPTIONS. So start them with an entry file of our
// own, which then loads the original one.
export const getMonkeyPatchElectronUtilityProcessScript = ({ entryPath }: { entryPath: string }): string => `function () {
  const { utilityProcess } = this
  const originalFork = utilityProcess.fork
  utilityProcess.fork = function (modulePath, args, options) {
    if (!Array.isArray(args)) {
      options = args
      args = []
    }
    const env = { ...(options?.env || process.env), VMLF_ORIGINAL_ENTRY: modulePath }
    return originalFork.call(this, ${JSON.stringify(entryPath)}, args, { ...options, env })
  }
}`
