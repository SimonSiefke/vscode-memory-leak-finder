// Helpers for scenarios that render something. They get the packages as arguments, because scenario files load them on demand.

export const until = async <T>(check: () => T, timeout = 5000): Promise<NonNullable<T>> => {
  const deadline = performance.now() + timeout
  while (true) {
    const value = check()
    if (value) return value
    if (performance.now() > deadline) throw new Error(`Timed out waiting for ${check}\n${document.body.innerHTML.slice(0, 600)}`)
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

export const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

export const task = () => new Promise((resolve) => setTimeout(resolve, 0))

export const find = (selector: string) => document.querySelector<HTMLElement>(selector)

export const pointer = (target: EventTarget, type: string, options: PointerEventInit = {}) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      ...options,
    }),
  )

export const mouse = (target: EventTarget, type: string, options: MouseEventInit = {}) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, ...options }))

export const press = (target: EventTarget, key: string, options: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, composed: true, key, code: key, ...options }))

export const click = (target: HTMLElement) => {
  pointer(target, 'pointerdown')
  mouse(target, 'mousedown')
  pointer(target, 'pointerup')
  mouse(target, 'mouseup')
  target.click()
}

export const element = (tag = 'div', style = '') => {
  const node = document.createElement(tag)
  node.style.cssText = style
  return document.body.appendChild(node)
}

export interface Mounted {
  readonly container: HTMLElement
  render(node: unknown): void
  unmount(): void
}

/**
 * React keeps the last fibers of an unmounted tree for a while. Use the long-lived root to find what a component leaves behind in an
 * application that keeps running, and a new root per cycle to find what survives the whole application.
 */
export const createReactRoots = (createRoot: any, flushSync: any) => {
  let shared: Mounted | undefined
  const create = (): Mounted => {
    const container = element()
    // The default handler logs the error, and the inspector keeps everything that is logged.
    const root = createRoot(container, { onCaughtError: () => {} })
    return {
      container,
      render: (node) => flushSync(() => root.render(node)),
      unmount: () => {
        flushSync(() => root.unmount())
        container.remove()
      },
    }
  }
  return {
    ownRoot: create,
    sharedRoot: (): Mounted => {
      shared ??= create()
      const { container, render } = shared
      return { container, render, unmount: () => render(null) }
    },
  }
}
