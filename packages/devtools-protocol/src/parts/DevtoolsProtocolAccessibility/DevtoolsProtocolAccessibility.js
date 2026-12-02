import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import * as Invoke from '../Invoke/Invoke.js'

export const enable = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.AccessibilityEnable, options)
}

export const disable = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.AccessibilityDisable, options)
}

export const getFullAXTree = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.AccessibilityGetFullAXTree, options)
}
