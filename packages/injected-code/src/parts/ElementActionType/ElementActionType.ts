import { dispatchEditContextUpdate } from '../DispatchEditContextUpdate/DispatchEditContextUpdate.ts'
import * as DispatchEvent from '../DispatchEvent/DispatchEvent.ts'

const getNewValue = (value: any, selectionStart: any, selectionEnd: any, text: any) => {
  if (selectionStart === selectionEnd) {
    return value + text
  }
  return value.slice(0, selectionStart) + text + value.slice(selectionEnd)
}

// Compare tag names, not prototypes: an element in an auxiliary window can come from
// another realm, where instanceof against this realm's HTMLInputElement is false.
export const isInputElement = (element: any) => {
  return Boolean(element) && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA')
}

export const type = (element: any, options: any) => {
  const { selectionEnd, selectionStart } = element
  const oldValue = element.value || ''
  const newValue = getNewValue(oldValue, selectionStart, selectionEnd, options.text)
  if (isInputElement(element)) {
    element.value = newValue
  }
  dispatchEditContextUpdate(element, newValue)
  DispatchEvent.input(element, {
    inputType: 'insertText',
  })
  DispatchEvent.change(element, {})
}
