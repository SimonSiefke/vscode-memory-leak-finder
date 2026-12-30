import { expect, test } from '@jest/globals'
import { setChecked } from '../src/parts/ElementActionSetChecked/ElementActionSetChecked.ts'
import { isInputElement, type } from '../src/parts/ElementActionType/ElementActionType.ts'

// Auxiliary windows render elements that belong to another realm, like an iframe document here.
const createForeignDocument = (): Document => {
  const iframe = document.createElement('iframe')
  document.body.append(iframe)
  return iframe.contentDocument!
}

test('type - sets the value of an input from another realm', () => {
  const foreignDocument = createForeignDocument()
  const input = foreignDocument.createElement('input')
  foreignDocument.body.append(input)
  expect(input instanceof HTMLInputElement).toBe(false)
  let inputEvents = 0
  input.addEventListener('input', () => inputEvents++)
  type(input, { text: 'Chat Window' })
  expect(input.value).toBe('Chat Window')
  expect(inputEvents).toBe(1)
})

test('isInputElement - accepts inputs and textareas from any realm', () => {
  const foreignDocument = createForeignDocument()
  expect(isInputElement(document.createElement('input'))).toBe(true)
  expect(isInputElement(foreignDocument.createElement('input'))).toBe(true)
  expect(isInputElement(foreignDocument.createElement('textarea'))).toBe(true)
  expect(isInputElement(foreignDocument.createElement('div'))).toBe(false)
  expect(isInputElement(null)).toBe(false)
})

test('setChecked - checks a checkbox from another realm', () => {
  const foreignDocument = createForeignDocument()
  const checkbox = foreignDocument.createElement('input')
  checkbox.type = 'checkbox'
  foreignDocument.body.append(checkbox)
  setChecked(checkbox, { value: true })
  expect(checkbox.checked).toBe(true)
  expect(checkbox.hasAttribute('aria-checked')).toBe(false)
})
