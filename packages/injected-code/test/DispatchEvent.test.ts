import { expect, test } from '@jest/globals'
import * as DispatchEvent from '../src/parts/DispatchEvent/DispatchEvent.ts'

// pointerDown/pointerUp are left out: jsdom has no PointerEvent.
const cases: ReadonlyArray<readonly [keyof typeof DispatchEvent, string]> = [
  ['change', 'change'],
  ['click', 'click'],
  ['contextMenu', 'contextmenu'],
  ['dblclick', 'dblclick'],
  ['focus', 'focus'],
  ['input', 'input'],
  ['keyDown', 'keydown'],
  ['keyPress', 'keypress'],
  ['keyUp', 'keyup'],
  ['mouseDown', 'mousedown'],
  ['mouseEnter', 'mouseenter'],
  ['mouseMove', 'mousemove'],
  ['mouseOver', 'mouseover'],
  ['mouseUp', 'mouseup'],
  ['wheel', 'wheel'],
]

test.each(cases)('%s - dispatches a %s event on the element', (name, eventType) => {
  const element = document.createElement('div')
  const received: string[] = []
  element.addEventListener(eventType, (event) => received.push(event.type))
  const dispatch = DispatchEvent[name] as (element: Element, options: object) => unknown
  dispatch(element, {})
  expect(received).toEqual([eventType])
})
