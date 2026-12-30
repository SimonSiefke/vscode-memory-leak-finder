import * as DispatchEvent from '../DispatchEvent/DispatchEvent.ts'

export const setChecked = (element: HTMLElement, options: { value: boolean }): void => {
  const { value } = options
  // Tag name instead of instanceof, so checkboxes from another realm (auxiliary windows) count too.
  const isInput = element.tagName === 'INPUT' && (element as HTMLInputElement).type === 'checkbox'

  if (isInput) {
    ;(element as HTMLInputElement).checked = value
    DispatchEvent.change(element, {})
    DispatchEvent.input(element, {})
  } else {
    // For elements with aria-checked attribute (like VS Code custom checkboxes)
    if (value) {
      element.setAttribute('aria-checked', 'true')
    } else {
      element.setAttribute('aria-checked', 'false')
    }
    DispatchEvent.click(element, {})
  }
}
