import type { Dynamic } from '../Types/Types.ts'
import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'

// Development builds of Copilot Chat install source-map-support. The first
// error stack that is formatted makes it parse the source map of the whole
// extension, which takes about 300 MB in millions of small objects. A heap
// snapshot of them needs more than 13 GB of memory, so the extension host
// crashes, and it looks like a leak when it happens during a measurement.

const cacheNames = new Set(['fileContentsCache', 'sourceMapCache'])

// VS Code wraps the handler that an extension sets in a handler of its own.
const maxDepth = 2

const clear = `function () {
  for (const key of Object.keys(this)) {
    delete this[key]
  }
}`

const getProperties = async (session: Session, objectId: string): Promise<Dynamic> => {
  // The raw response has the internal properties, such as [[Scopes]].
  const response = await session.invoke<Dynamic>('Runtime.getProperties', { objectId, ownProperties: true })
  return response.result || {}
}

const getClosures = async (session: Session, functionId: string): Promise<readonly Dynamic[]> => {
  const { internalProperties = [] } = await getProperties(session, functionId)
  const scopesId = internalProperties.find((property: Dynamic) => property.name === '[[Scopes]]')?.value?.objectId
  if (!scopesId) {
    return []
  }
  const { result: scopes = [] } = await getProperties(session, scopesId)
  return scopes.filter((scope: Dynamic) => scope.value?.description?.startsWith('Closure')).map((scope: Dynamic) => scope.value)
}

const clearCaches = async (session: Session, functionId: string, depth: number): Promise<void> => {
  const functionIds: string[] = []
  // From the inside out, since the outermost closure can be a whole bundle.
  for (const [index, closure] of (await getClosures(session, functionId)).entries()) {
    const { result: variables = [] } = await getProperties(session, closure.objectId)
    const caches = variables.filter(({ name, value }: Dynamic) => cacheNames.has(name) && value?.objectId)
    for (const { value } of caches) {
      await DevtoolsProtocolRuntime.callFunctionOn(session, { functionDeclaration: clear, objectId: value.objectId })
    }
    if (caches.length > 0) {
      return
    }
    if (index === 0) {
      functionIds.push(...variables.filter(({ value }: Dynamic) => value?.type === 'function').map(({ value }: Dynamic) => value.objectId))
    }
  }
  if (depth < maxDepth) {
    for (const id of functionIds) {
      await clearCaches(session, id, depth + 1)
    }
  }
}

/** Removes the source maps that source-map-support has loaded and keeps it from loading them again. */
export const releaseSourceMaps = async (session: Session): Promise<void> => {
  const objectGroup = ObjectGroupId.create()
  try {
    const response = await session.invoke<Dynamic>('Runtime.evaluate', { expression: 'Error.prepareStackTrace', objectGroup })
    const handler = response.result?.result
    if (handler?.type !== 'function') {
      return
    }
    // VS Code goes back to its own handler when this is unset.
    await DevtoolsProtocolRuntime.evaluate(session, { expression: 'Error.prepareStackTrace = undefined' })
    await clearCaches(session, handler.objectId, 0)
  } finally {
    await releaseObjectGroup(session, objectGroup)
  }
}
