import { expect, test } from '@jest/globals'
import { isHtmlElement, isHtmlElementWithTagName } from '../src/parts/IsHtmlElement/IsHtmlElement.ts'

// Auxiliary windows render elements that belong to another realm, like an iframe document here.
const createForeignDocument = (): Document => {
  const iframe = document.createElement('iframe')
  document.body.append(iframe)
  return iframe.contentDocument!
}

test('isHtmlElement - accepts HTML elements from this and other realms', () => {
  const foreignButton = createForeignDocument().createElement('button')
  expect(foreignButton instanceof HTMLElement).toBe(false)
  expect(isHtmlElement(foreignButton)).toBe(true)
  expect(isHtmlElement(document.createElement('div'))).toBe(true)
})

test('isHtmlElement - rejects non-elements and SVG elements', () => {
  expect(isHtmlElement(null)).toBe(false)
  expect(isHtmlElement(undefined)).toBe(false)
  expect(isHtmlElement({ nodeType: 1 })).toBe(false)
  expect(isHtmlElement(document.createTextNode('text'))).toBe(false)
  expect(isHtmlElement(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))).toBe(false)
})

test('isHtmlElementWithTagName - matches the tag name across realms', () => {
  const foreignDocument = createForeignDocument()
  expect(isHtmlElementWithTagName(foreignDocument.createElement('a'), 'A')).toBe(true)
  expect(isHtmlElementWithTagName(foreignDocument.createElement('style'), 'STYLE')).toBe(true)
  expect(isHtmlElementWithTagName(foreignDocument.createElement('a'), 'BUTTON')).toBe(false)
})
