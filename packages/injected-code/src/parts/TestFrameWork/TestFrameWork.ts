import { actuallyDispatchEvent } from '../ActuallyDispatchEvent/ActuallyDispatchEvent.ts'
import * as Assert from '../Assert/Assert.ts'
import { AssertionError } from '../AssertionError/AssertionError.ts'
import * as ConditionErrorMap from '../ConditionErrorMap/ConditionErrorMap.ts'
import * as DomEventType from '../DomEventType/DomEventType.ts'
import * as ElementAction from '../ElementAction/ElementAction.ts'
import * as GetKeyboardEventOptions from '../GetKeyboardEventOptions/GetKeyboardEventOptions.ts'
import * as IsHtmlElement from '../IsHtmlElement/IsHtmlElement.ts'
import * as KeyBoardActions from '../KeyBoardActions/KeyBoardActions.ts'
import * as MultiElementConditionMap from '../MultiElementConditionMap/MultiElementConditionMap.ts'
import * as QuerySelector from '../QuerySelector/QuerySelector.ts'
import * as SingleElementConditionMap from '../SingleElementConditionMap/SingleElementConditionMap.ts'
import * as Timeout from '../Timeout/Timeout.ts'

const create$Overlay = () => {
  const $TestOverlay = document.createElement('div')
  $TestOverlay.id = 'TestOverlay'
  $TestOverlay.style.position = 'fixed'
  $TestOverlay.style.bottom = '0px'
  $TestOverlay.style.left = '0px'
  $TestOverlay.style.right = '0px'
  $TestOverlay.style.height = '20px'
  $TestOverlay.style.whiteSpace = 'nowrap'
  $TestOverlay.style.contain = 'strict'
  $TestOverlay.style.userSelect = 'text'
  $TestOverlay.style.color = 'black'
  return $TestOverlay
}

export const showOverlay = (state: string, background: string, text: string): void => {
  const $TestOverlay = create$Overlay()
  $TestOverlay.dataset.state = state
  $TestOverlay.style.background = background
  $TestOverlay.textContent = text
  document.body.append($TestOverlay)
}

const Time = {
  getTimeStamp() {
    return performance.now()
  },
}

const maxTimeout = 2000

export const performAction = async (locator: any, fnName: string, options: any): Promise<void> => {
  Assert.object(locator)
  Assert.string(fnName)
  Assert.object(options)
  const startTime = Time.getTimeStamp()
  const endTime = startTime + maxTimeout
  let currentTime = startTime
  const fn = (ElementAction as Record<string, any>)[fnName]
  if (!fn) {
    throw new Error(`action ${fnName} not found`)
  }
  while (currentTime < endTime) {
    const element = QuerySelector.querySelector(locator.selector)
    if (element) {
      fn(element, options)
      return
    }
    await Timeout.waitForMutation(document.body, 100)
    currentTime = Time.getTimeStamp()
  }
  throw new Error(`element not found ${locator.selector}`)
}

export const performKeyBoardAction = (fnName: string, options: any): void => {
  const fn = (KeyBoardActions as Record<string, any>)[fnName]
  fn(options)
}

export const checkSingleElementCondition = async (locator: any, fnName: any, options: any) => {
  Assert.object(locator)
  Assert.string(fnName)
  Assert.object(options)
  const startTime = Time.getTimeStamp()
  const timeout = options.timeout || maxTimeout
  const endTime = startTime + timeout
  let currentTime = startTime
  const fn = SingleElementConditionMap.getFunction(fnName)
  while (currentTime < endTime) {
    const element = QuerySelector.querySelector(locator.selector)
    if (element) {
      const successful = fn(element, options)
      if (successful) {
        return
      }
    }
    await Timeout.waitForMutation(document.body, 100)
    currentTime = Time.getTimeStamp()
  }
  const errorMessageFn = ConditionErrorMap.getFunction(fnName)
  const message = errorMessageFn(locator, options)
  throw new AssertionError(message)
}

export const checkHidden = async (locator: any, options: any) => {
  Assert.object(locator)
  Assert.object(options)
  const startTime = Time.getTimeStamp()
  const timeout = options.timeout || maxTimeout
  const endTime = startTime + timeout
  let currentTime = startTime
  const fn = SingleElementConditionMap.getFunction('toBeHidden')
  while (currentTime < endTime) {
    const element = QuerySelector.querySelector(locator.selector)
    if (!element) {
      return
    }
    const successful = fn(element, options)
    if (successful) {
      return
    }
    await Timeout.waitForMutation(document.body, 100)
    currentTime = Time.getTimeStamp()
  }
  const errorMessageFn = ConditionErrorMap.getFunction('toBeHidden')
  const message = errorMessageFn(locator, options)
  throw new AssertionError(message)
}

export const checkTitle = async (expectedTitle: any) => {
  Assert.string(expectedTitle)
  const startTime = Time.getTimeStamp()
  const endTime = startTime + maxTimeout
  let currentTime = startTime
  while (currentTime < endTime) {
    const element = document.querySelector('title')
    if (element) {
      const successful = document.title === expectedTitle
      if (successful) {
        return
      }
    }
    await Timeout.waitForMutation(document.head, 100)
    currentTime = Time.getTimeStamp()
  }
  const message = `expected title to be "${expectedTitle}" but was "${document.title}"`
  throw new AssertionError(message)
}

export const checkMultiElementCondition = async (locator: any, fnName: any, options: any) => {
  const startTime = Time.getTimeStamp()
  const timeout = options.timeout || maxTimeout
  const endTime = startTime + timeout
  let currentTime = startTime
  const fn = MultiElementConditionMap.getFunction(fnName)
  while (currentTime < endTime) {
    const elements = QuerySelector.querySelectorAll(locator.selector)
    const successful = fn(elements, options)
    if (successful) {
      return
    }
    await Timeout.waitForMutation(document.body, 100)
    currentTime = Time.getTimeStamp()
  }
  const errorMessageFn = ConditionErrorMap.getFunction(fnName)
  const message = errorMessageFn(locator, options)
  throw new AssertionError(message)
}

export const pressKeyExponential = async ({ key, timeout = maxTimeout, waitFor }: any) => {
  Assert.string(key)
  Assert.object(waitFor)
  const locator = waitFor
  const exponentialFactor = 2
  const startTime = Time.getTimeStamp()
  const endTime = startTime + timeout
  let currentTime = startTime
  const toBeVisible = SingleElementConditionMap.getFunction('toBeVisible')
  let current = 1
  const keyboardEventOptions = GetKeyboardEventOptions.getKeyboardEventOptions(key)
  while (currentTime < endTime) {
    KeyBoardActions.press(keyboardEventOptions)
    const element = QuerySelector.querySelector(locator.selector)
    if (element && toBeVisible(element, {} as any)) {
      return
    }
    current *= exponentialFactor
    await Timeout.waitForMutation(document.body, current)
    currentTime = Time.getTimeStamp()
  }
  const message = `expected locator "${locator.selector}" to be visible when pressing "${key}"`
  throw new AssertionError(message)
}

export const typeAndWaitFor = async ({ locator, text, timeout = maxTimeout, waitFor }: any) => {
  Assert.object(locator)
  Assert.string(text)
  Assert.object(waitFor)
  const queryRefreshInterval = 500
  const startTime = Time.getTimeStamp()
  const endTime = startTime + timeout
  let currentTime = startTime
  const toBeVisible = SingleElementConditionMap.getFunction('toBeVisible')
  const fn = ElementAction['setValue']
  let typedElement: Element | undefined
  let lastTypedAt = -Infinity
  while (currentTime < endTime) {
    const waitForElement = QuerySelector.querySelector(waitFor.selector)
    if (waitForElement && toBeVisible(waitForElement, {} as any)) {
      return
    }
    const element = QuerySelector.querySelector(locator.selector) as any
    // Give debounced searches time to finish, but refresh empty/stale results
    // after workspace changes or asynchronous provider initialization.
    if (element && (typedElement !== element || element.value !== text || currentTime - lastTypedAt >= queryRefreshInterval)) {
      fn(element, { text: '' })
      fn(element, { text })
      typedElement = element
      lastTypedAt = currentTime
    }
    await Timeout.waitForMutation(document.body, Math.min(100, endTime - currentTime))
    currentTime = Time.getTimeStamp()
  }
  const message = `expected locator "${waitFor.selector}" to be visible within ${timeout}ms when typing "${text}"`
  throw new AssertionError(message)
}

export const clickExponential = async ({ button = '', locator, timeout = maxTimeout, waitFor, waitForHidden }: any) => {
  const exponentialFactor = 2
  const startTime = Time.getTimeStamp()
  const endTime = startTime + timeout
  let currentTime = startTime
  const toBeHidden = SingleElementConditionMap.getFunction('toBeHidden')
  const toBeVisible = SingleElementConditionMap.getFunction('toBeVisible')
  let current = 1
  const clickOptions: any = {
    bubbles: true,
    button,
  }
  while (currentTime < endTime) {
    const element = QuerySelector.querySelector(locator.selector)
    if (element) {
      ElementAction.click(element, clickOptions)
    }
    if (waitFor) {
      const visibleElement = QuerySelector.querySelector(waitFor.selector)
      if (visibleElement && toBeVisible(visibleElement, {} as any)) {
        return
      }
    } else if (waitForHidden) {
      const hiddenElement = QuerySelector.querySelector(waitForHidden.selector)
      if (!hiddenElement || toBeHidden(hiddenElement, {} as any)) {
        return
      }
    }
    current *= exponentialFactor
    await Timeout.waitForMutation(document.body, current)
    currentTime = Time.getTimeStamp()
  }
  let message = ''
  if (waitForHidden) {
    message = `expected locator "${waitForHidden.selector}" to be hidden when clicking "${locator.selector}"`
  } else if (waitFor) {
    message = `expected locator "${waitFor.selector}" to be visible when clicking "${locator.selector}"`
  }
  throw new AssertionError(message)
}

export const pressKey = async (key: any) => {
  Assert.string(key)
  const keyboardEventOptions = GetKeyboardEventOptions.getKeyboardEventOptions(key)
  KeyBoardActions.press(keyboardEventOptions)
  const { activeElement } = document
  if (
    key === 'Enter' &&
    (IsHtmlElement.isHtmlElementWithTagName(activeElement, 'A') || IsHtmlElement.isHtmlElementWithTagName(activeElement, 'BUTTON'))
  ) {
    activeElement.click()
  }
}

export const type = (text: any) => {
  Assert.string(text)
  const fn = ElementAction.type
  fn(document.activeElement, { text })
}

export const getValue = (locator: any) => {
  const element = QuerySelector.querySelector(locator.selector) as HTMLInputElement
  if (!element) {
    throw new Error(`element not found`)
  }
  return element.value
}

const insertTextWithRange = (element: HTMLElement, value: string): void => {
  const selection = document.getSelection()
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0)
    if (element.contains(range.commonAncestorContainer)) {
      range.deleteContents()
      const text = document.createTextNode(value)
      range.insertNode(text)
      range.setStartAfter(text)
      range.collapse(true)
      selection.removeAllRanges()
      selection.addRange(range)
      return
    }
  }
  element.textContent = `${element.textContent || ''}${value}`
}

export const contentEditableInsert = ({ value }: any) => {
  const element = document.activeElement
  const before = IsHtmlElement.isHtmlElement(element) && element.isContentEditable ? element.textContent : undefined
  // TODO find non-deprecated alternative
  const didInsert = document.execCommand('insertText', false, value)
  if (didInsert && (before === undefined || value === '' || (IsHtmlElement.isHtmlElement(element) && element.textContent !== before))) {
    return
  }
  if (!IsHtmlElement.isHtmlElement(element) || !element.isContentEditable) {
    return
  }
  insertTextWithRange(element, value)
  element.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }))
}

export const boundingBox = (locator: any) => {
  const element = QuerySelector.querySelector(locator.selector)
  if (!element) {
    throw new Error(`element not found ${locator.selector}`)
  }
  const rect = element.getBoundingClientRect()
  return {
    height: rect.height,
    width: rect.width,
    x: rect.x,
    y: rect.y,
  }
}

const getTextFromSheet = (style: HTMLStyleElement) => {
  if (!style.sheet) {
    return ''
  }
  const all: string[] = []
  for (let i = 0; i < style.sheet.cssRules.length; i++) {
    const rule = style.sheet.cssRules.item(i)
    all.push(rule?.cssText || '')
  }
  return all.join('\n')
}

export const getTextContent = async (locator: any, { allowHidden = false } = {}) => {
  Assert.object(locator)
  const element = QuerySelector.querySelector(locator.selector)
  if (!element) {
    throw new Error(`element not found ${locator.selector}`)
  }
  if (allowHidden) {
    const text = element.textContent
    if (text) {
      return text
    }
    if (IsHtmlElement.isHtmlElementWithTagName(element, 'STYLE')) {
      return getTextFromSheet(element as HTMLStyleElement)
    }
    return text
  }

  const toBeVisible = SingleElementConditionMap.getFunction('toBeVisible')
  if (!toBeVisible(element, {} as any)) {
    throw new Error(`must be visible`)
  }
  const text = element.textContent
  return text
}

export const getAttribute = async (locator: any, attributeName: any) => {
  Assert.object(locator)
  const element = QuerySelector.querySelector(locator.selector)
  if (!element) {
    throw new Error(`element not found ${locator.selector}`)
  }
  const toBeVisible = SingleElementConditionMap.getFunction('toBeVisible')
  if (!toBeVisible(element, {} as any)) {
    throw new Error(`must be visible`)
  }
  const attributeValue = element.getAttribute(attributeName)
  return attributeValue
}

export const isVisible = async (locator: any) => {
  Assert.object(locator)
  const element = QuerySelector.querySelector(locator.selector)
  if (!element) {
    return false
  }
  const toBeVisible = SingleElementConditionMap.getFunction('toBeVisible')
  return toBeVisible(element, {} as any)
}

export const count = (locator: any) => {
  Assert.object(locator)
  const elements = QuerySelector.querySelectorAll(locator.selector)
  const count = elements.length
  return count
}

// TODO move mouseState to node process?
const mouseState = {
  x: 0,
  y: 0,
}

const pointerLikeEvent = (element: any, pointerEventType: any, mouseEventType: any, x: any, y: any, button: number = 0) => {
  const buttons = 0
  const bubbles = true
  actuallyDispatchEvent(element, pointerEventType, {
    // pointerType,
    bubbles,
    button,
    buttons,
    clientX: x,
    clientY: y,
    // pointerId,
  })
  actuallyDispatchEvent(element, mouseEventType, {
    // pointerType,
    bubbles,
    button,
    buttons,
    clientX: x,
    clientY: y,
    // pointerId,
  })
}

export const mouseDown = async (button = 0) => {
  const { x, y } = mouseState
  const element = document.elementFromPoint(x, y)
  if (!element) {
    throw new Error(`no element found at mouse position ${x} ${y}`)
  }
  pointerLikeEvent(element, DomEventType.PointerDown, DomEventType.MouseDown, x, y, button)
}

export const mouseMove = async (x: any, y: any) => {
  Assert.number(x)
  Assert.number(y)
  if (x < 0) {
    throw new Error(`x must be positive`)
  }
  if (y < 0) {
    throw new Error(`y must be positive`)
  }
  mouseState.x = x
  mouseState.y = y
  const element = document.elementFromPoint(x, y)
  if (!element) {
    throw new Error(`no element found at mouse position ${x} ${y}`)
  }
  pointerLikeEvent(element, DomEventType.PointerMove, DomEventType.MouseMove, x, y)
}

export const mouseUp = async () => {
  const { x, y } = mouseState
  const element = document.elementFromPoint(x, y)
  if (!element) {
    throw new Error(`no element found at mouse position ${x} ${y}`)
  }
  pointerLikeEvent(element, DomEventType.PointerUp, DomEventType.MouseUp, x, y)
}
