// Moves the mouse to the center of an element and dispatches the same events as a browser:
// the previous element gets mouseout and mouseleave, which Locator.hover does not send.
export const moveMouse = async (page: any, locator: any): Promise<void> => {
  const box = await locator.boundingBox()
  if (!box) {
    throw new Error('element to move the mouse to has no bounding box')
  }
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.evaluate({
    expression: `(() => {
  const clientX = ${JSON.stringify(x)}
  const clientY = ${JSON.stringify(y)}
  const next = document.elementFromPoint(clientX, clientY)
  const previous = globalThis.__moveMouseTarget?.isConnected ? globalThis.__moveMouseTarget : undefined
  globalThis.__moveMouseTarget = next
  const getPath = (element) => {
    const path = []
    for (let current = element; current; current = current.parentElement) {
      path.push(current)
    }
    return path
  }
  const fire = (target, type, relatedTarget, bubbles) => {
    target.dispatchEvent(new MouseEvent(type, { bubbles, cancelable: bubbles, clientX, clientY, relatedTarget, view: window }))
  }
  if (previous !== next) {
    const previousPath = getPath(previous)
    const nextPath = getPath(next)
    if (previous) {
      fire(previous, 'mouseout', next, true)
      for (const element of previousPath.filter((element) => !nextPath.includes(element))) {
        fire(element, 'mouseleave', next, false)
      }
    }
    if (next) {
      fire(next, 'mouseover', previous, true)
      for (const element of nextPath.filter((element) => !previousPath.includes(element)).reverse()) {
        fire(element, 'mouseenter', previous, false)
      }
    }
  }
  if (next) {
    fire(next, 'mousemove', null, true)
  }
})()`,
  })
}
