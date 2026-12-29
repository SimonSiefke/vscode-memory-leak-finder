import * as IsMacos from '../IsMacos/IsMacos.ts'

export const getOpenQuickPickCommands = (platform: string): string => {
  return IsMacos.isMacos(platform) ? 'Meta+Shift+P' : 'Control+Shift+P'
}

export const getOpenQuickPickFiles = (platform: string): string => {
  return IsMacos.isMacos(platform) ? 'Meta+P' : 'Control+P'
}

export const Escape = 'Escape'
export const F12 = 'F12'
export const F9 = 'F9'
export const F2 = 'F2'
export const F1 = 'F1'
export const ArrowDown = 'ArrowDown'
export const ArrowUp = 'ArrowUp'

export const getCopy = (platform: string): string => {
  return IsMacos.isMacos(platform) ? 'Meta+C' : 'Control+C'
}

export const getCloseTab = (platform: string): string => {
  return IsMacos.isMacos(platform) ? 'Meta+w' : 'Control+w'
}

export const getCloseAllTabs = (platform: string): readonly string[] => {
  const modifier = IsMacos.isMacos(platform) ? 'Meta' : 'Control'
  return [`${modifier}+k`, getCloseTab(platform)]
}
