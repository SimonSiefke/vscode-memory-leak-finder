export const beforeSetup = async (module: any, context: any) => {
  if (module.beforeSetup) {
    await module.beforeSetup(context)
  }
}

export const setup = async (module: any, context: any) => {
  if (module.setup) {
    await module.setup(context)
  }
}

export const teardown = async (module: any, context: any) => {
  if (module.teardown) {
    await module.teardown(context)
  }
}

export const run = async (module: any, context: any) => {
  if (!module.run) {
    throw new Error(`test case is missing a run function`)
  }
  const result = await module.run(context)
  // Only pass generated identifiers back to the coordinator. Other return
  // values can contain non-serializable objects and stay local to the test.
  if (Array.isArray(result?.retiredResources)) {
    return result.retiredResources.filter((id: unknown) => typeof id === 'string' && id.length > 0)
  }
  return undefined
}
