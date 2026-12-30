import type { Scenario } from '../../src/types.ts'
import { element, frame, task, until } from './shared/ui.ts'

export const packages = { '@floating-ui/dom': '1.8.1' }
let ui: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ui = await importPackage('@floating-ui/dom')
}

interface Elements {
  readonly scroller: HTMLElement
  readonly reference: HTMLElement
  readonly floating: HTMLElement
}

const append = (parent: Node, style: string) => {
  const node = document.createElement('div')
  node.style.cssText = style
  node.onclick = () => {}
  return parent.appendChild(node)
}

const create = (parent: Node = document.body): Elements => {
  const scroller = append(parent, 'overflow:auto;width:200px;height:100px;position:relative')
  append(scroller, 'height:500px')
  const reference = append(scroller, 'width:50px;height:20px;position:absolute;top:10px')
  const floating = append(document.body, 'position:absolute;width:40px;height:40px;top:0;left:0')
  return { scroller, reference, floating }
}

const remove = ({ floating, scroller }: Elements) => {
  scroller.remove()
  floating.remove()
}

const middlewares: Record<string, () => unknown[]> = {
  none: () => [],
  'offset-flip-shift': () => [ui.offset(8), ui.flip(), ui.shift({ limiter: ui.limitShift() })],
  'auto-placement': () => [ui.autoPlacement()],
  size: () => [ui.size({ apply: () => {} })],
  hide: () => [ui.hide(), ui.hide({ strategy: 'escaped' })],
  inline: () => [ui.inline()],
  arrow: () => [ui.arrow({ element: document.createElement('div') })],
  'detect-overflow': () => [{ name: 'custom', fn: async (state: any) => ({ data: await ui.detectOverflow(state) }) }],
}

export const scenarios: Record<string, Scenario> = {
  'compute-position-virtual-element': {
    run: async () => {
      const elements = create()
      const virtual = { getBoundingClientRect: () => new DOMRect(10, 10, 20, 20), contextElement: elements.reference }
      await ui.computePosition(virtual, elements.floating, { middleware: [ui.flip(), ui.inline()] })
      remove(elements)
    },
  },
  'compute-position-removed-before-result': {
    run: async () => {
      const elements = create()
      const result = ui.computePosition(elements.reference, elements.floating, { middleware: [ui.flip()] })
      remove(elements)
      await result
    },
  },
  'compute-position-shadow-dom': {
    run: async () => {
      const host = element()
      const elements = create(host.attachShadow({ mode: 'open' }))
      await ui.computePosition(elements.reference, elements.floating, { strategy: 'fixed', middleware: [ui.shift()] })
      remove(elements)
      host.remove()
    },
  },
}

for (const [name, middleware] of Object.entries(middlewares)) {
  scenarios[`compute-position-${name}`] = {
    run: async () => {
      const elements = create()
      await ui.computePosition(elements.reference, elements.floating, { middleware: middleware() })
      remove(elements)
    },
  }
}

const options: Record<string, object> = {
  default: {},
  'animation-frame': { animationFrame: true },
  'no-layout-shift': { layoutShift: false },
  'only-resize': { ancestorScroll: false, ancestorResize: false, layoutShift: false },
  'only-layout-shift': { ancestorScroll: false, ancestorResize: false, elementResize: false },
}

type Ending = (elements: Elements, cleanup: () => void, isUpdated: () => number) => Promise<unknown>

const endings: Record<string, Ending> = {
  cleanup: async (elements, cleanup) => {
    cleanup()
    remove(elements)
  },
  'cleanup-after-updates': async (elements, cleanup, isUpdated) => {
    await frame()
    elements.scroller.scrollTop = 5
    elements.reference.style.width = '80px'
    elements.floating.style.width = '80px'
    window.dispatchEvent(new Event('resize'))
    await until(() => isUpdated() > 1)
    cleanup()
    remove(elements)
  },
  'layout-shift': async (elements, cleanup, isUpdated) => {
    await frame()
    await task()
    const count = isUpdated()
    elements.reference.style.top = '30px'
    for (let i = 0; i < 3 && isUpdated() === count; i++) await frame()
    cleanup()
    remove(elements)
  },
  'elements-removed-first': async (elements, cleanup) => {
    await frame()
    remove(elements)
    await frame()
    cleanup()
  },
  'reference-hidden': async (elements, cleanup) => {
    elements.reference.style.display = 'none'
    await frame()
    await frame()
    cleanup()
    remove(elements)
  },
  'reference-moved-to-other-parent': async (elements, cleanup) => {
    await frame()
    document.body.append(elements.reference)
    await frame()
    cleanup()
    elements.reference.remove()
    remove(elements)
  },
  'cleanup-twice': async (elements, cleanup) => {
    cleanup()
    cleanup()
    remove(elements)
  },
}

for (const [option, value] of Object.entries(options)) {
  for (const [ending, end] of Object.entries(endings)) {
    if (ending === 'cleanup-after-updates' && option === 'only-layout-shift') continue
    scenarios[`auto-update-${option}-${ending}`] = {
      run: async () => {
        const elements = create()
        let updates = 0
        const cleanup = ui.autoUpdate(elements.reference, elements.floating, () => updates++, value)
        await end(elements, cleanup, () => updates)
      },
    }
  }
}

let shared: Elements | undefined
const longLived: Record<string, () => Promise<unknown>> = {
  'reopened-on-same-reference': async () => {
    const floating = append(document.body, 'position:absolute')
    const cleanup = ui.autoUpdate(shared!.reference, floating, () => {})
    await ui.computePosition(shared!.reference, floating)
    await frame()
    cleanup()
    floating.remove()
  },
  'new-reference-in-same-scroller': async () => {
    const reference = append(shared!.scroller, 'width:10px;height:10px')
    const cleanup = ui.autoUpdate(reference, shared!.floating, () => {})
    await frame()
    cleanup()
    reference.remove()
  },
  'virtual-reference': async () => {
    const virtual = { getBoundingClientRect: () => new DOMRect(10, 10, 20, 20), contextElement: shared!.reference }
    const cleanup = ui.autoUpdate(virtual, shared!.floating, () => {})
    await frame()
    cleanup()
  },
}
for (const [name, run] of Object.entries(longLived)) {
  scenarios[`long-lived-${name}`] = {
    run: () => {
      shared ??= create()
      return run()
    },
  }
}

scenarios['iframe-reference'] = {
  run: async () => {
    const iframe = document.body.appendChild(document.createElement('iframe'))
    const reference = iframe.contentDocument!.createElement('div')
    iframe.contentDocument!.body.append(reference)
    const floating = append(document.body, 'position:absolute')
    const cleanup = ui.autoUpdate(reference, floating, () => {})
    await ui.computePosition(reference, floating, { middleware: [ui.flip()] })
    await frame()
    cleanup()
    floating.remove()
    iframe.remove()
  },
}
