import type { Scenario } from '../../src/types.ts'
import { element, frame, until } from './shared/ui.ts'

export const packages = { '@tanstack/virtual-core': '3.22.2' }
let core: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  core = await importPackage('@tanstack/virtual-core')
}

const createScroller = (count = 100) => {
  const scroller = element('div', 'overflow:auto;width:200px;height:100px;position:relative')
  const content = scroller.appendChild(document.createElement('div'))
  content.style.cssText = `height:${count * 20}px;width:5000px`
  scroller.onclick = () => {}
  return scroller
}

const elementOptions = (getScrollElement: () => HTMLElement | null, extra: object = {}) => ({
  count: 100,
  getScrollElement,
  estimateSize: () => 20,
  scrollToFn: core.elementScroll,
  observeElementRect: core.observeElementRect,
  observeElementOffset: core.observeElementOffset,
  onChange: () => {},
  ...extra,
})

const windowOptions = (extra: object = {}) => ({
  count: 100,
  getScrollElement: () => window,
  estimateSize: () => 20,
  scrollToFn: core.windowScroll,
  observeElementRect: core.observeWindowRect,
  observeElementOffset: core.observeWindowOffset,
  initialOffset: 0,
  onChange: () => {},
  ...extra,
})

const start = (options: object) => {
  const virtualizer = new core.Virtualizer(options)
  const unmount = virtualizer._didMount()
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()
  return { virtualizer, unmount }
}

const variants: Record<string, () => object> = {
  default: () => ({}),
  horizontal: () => ({ horizontal: true }),
  lanes: () => ({ lanes: 3, gap: 4 }),
  'scrollend-event': () => ({ useScrollendEvent: true }),
  'animation-frame-observer': () => ({ useAnimationFrameWithResizeObserver: true }),
  'right-to-left': () => ({ horizontal: true, isRtl: true }),
  'sticky-range': () => ({ rangeExtractor: (range: any) => [0, ...core.defaultRangeExtractor(range)], scrollMargin: 10, paddingStart: 5 }),
}

export const scenarios: Record<string, Scenario> = {}

for (const [name, variant] of Object.entries(variants)) {
  scenarios[`element-${name}`] = {
    run: async () => {
      const scroller = createScroller()
      if (name === 'right-to-left') scroller.dir = 'rtl'
      const { unmount, virtualizer } = start(elementOptions(() => scroller, variant()))
      virtualizer.scrollToIndex(50)
      await until(() => virtualizer.scrollOffset > 0 || virtualizer.scrollOffset < 0)
      unmount()
      scroller.remove()
    },
  }
}

const runs: Record<string, () => Promise<unknown>> = {
  'element-unmount-while-scrolling': async () => {
    const scroller = createScroller()
    const { unmount, virtualizer } = start(elementOptions(() => scroller, { isScrollingResetDelay: 100_000 }))
    scroller.scrollTop = 100
    await until(() => virtualizer.isScrolling)
    unmount()
    scroller.remove()
  },
  'element-smooth-scroll-unmount-midway': async () => {
    const scroller = createScroller()
    const { unmount, virtualizer } = start(elementOptions(() => scroller))
    virtualizer.scrollToIndex(90, { behavior: 'smooth' })
    await frame()
    unmount()
    scroller.remove()
  },
  'element-scroll-to-index-unmount-at-once': async () => {
    const scroller = createScroller()
    const { unmount, virtualizer } = start(elementOptions(() => scroller))
    virtualizer.scrollToIndex(90)
    virtualizer.scrollBy(10)
    virtualizer.scrollToOffset(5)
    unmount()
    scroller.remove()
  },
  'element-measured-items': async () => {
    const scroller = createScroller()
    const { unmount, virtualizer } = start(elementOptions(() => scroller))
    const nodes = virtualizer.getVirtualItems().map(({ index }: any) => {
      const node = scroller.firstElementChild!.appendChild(document.createElement('div'))
      node.dataset.index = index
      node.style.height = `${30 + index}px`
      virtualizer.measureElement(node)
      return node
    })
    await until(() => virtualizer.itemSizeCache.size > 0)
    for (const node of nodes) node.remove()
    virtualizer.measureElement(null)
    unmount()
    scroller.remove()
  },
  'element-removed-items-stay-measured': async () => {
    const scroller = createScroller()
    const { unmount, virtualizer } = start(elementOptions(() => scroller))
    for (let round = 0; round < 3; round++) {
      const node = scroller.firstElementChild!.appendChild(document.createElement('div'))
      node.dataset.index = String(round)
      node.style.height = `${30 + round}px`
      virtualizer.measureElement(node)
      await frame()
      node.remove()
      await frame()
    }
    unmount()
    scroller.remove()
  },
  'element-replaced': async () => {
    let scroller: HTMLElement | null = createScroller()
    const { unmount, virtualizer } = start(elementOptions(() => scroller))
    for (let i = 0; i < 3; i++) {
      scroller!.remove()
      scroller = createScroller()
      virtualizer._willUpdate()
      await frame()
    }
    unmount()
    scroller!.remove()
  },
  'element-disappears': async () => {
    let scroller: HTMLElement | null = createScroller()
    const { unmount, virtualizer } = start(elementOptions(() => scroller))
    scroller!.remove()
    scroller = null
    virtualizer._willUpdate()
    await frame()
    unmount()
  },
  'element-removed-before-unmount': async () => {
    const scroller = createScroller()
    const { unmount } = start(elementOptions(() => scroller))
    scroller.remove()
    await frame()
    unmount()
  },
  'element-count-changes': async () => {
    const scroller = createScroller()
    const { unmount, virtualizer } = start(elementOptions(() => scroller))
    for (const count of [1000, 0, 10]) {
      virtualizer.setOptions(elementOptions(() => scroller, { count, getItemKey: (index: number) => `${count}-${index}` }))
      virtualizer._willUpdate()
      virtualizer.getVirtualItems()
      virtualizer.measure()
    }
    unmount()
    scroller.remove()
  },
  'window-scroll': async () => {
    const page = element('div', 'height:5000px')
    const { unmount, virtualizer } = start(windowOptions())
    virtualizer.scrollToOffset(500)
    await until(() => virtualizer.scrollOffset > 0)
    virtualizer.scrollToOffset(0)
    await until(() => virtualizer.scrollOffset === 0)
    unmount()
    page.remove()
  },
  'window-scrollend-event': async () => {
    const { unmount } = start(windowOptions({ useScrollendEvent: true }))
    window.dispatchEvent(new Event('resize'))
    await frame()
    unmount()
  },
  'window-unmount-while-scrolling': async () => {
    const { unmount, virtualizer } = start(windowOptions({ isScrollingResetDelay: 100_000 }))
    window.dispatchEvent(new Event('scroll'))
    await until(() => virtualizer.isScrolling)
    unmount()
  },
  'window-remounted': async () => {
    const { unmount, virtualizer } = start(windowOptions())
    unmount()
    const again = virtualizer._didMount()
    virtualizer._willUpdate()
    await frame()
    again()
  },
}
for (const [name, run] of Object.entries(runs)) scenarios[name] = { run }

let scroller: HTMLElement | undefined
let virtualizer: any
scenarios['long-lived-scroll-element'] = {
  run: async () => {
    scroller ??= createScroller()
    const { unmount } = start(elementOptions(() => scroller!))
    scroller.scrollTop = scroller.scrollTop ? 0 : 50
    await frame()
    unmount()
  },
}
scenarios['long-lived-virtualizer-new-rows'] = {
  run: async () => {
    scroller ??= createScroller()
    virtualizer ??= start(elementOptions(() => scroller!, { count: 5 })).virtualizer
    const node = scroller.appendChild(document.createElement('div'))
    node.dataset.index = '1'
    node.onclick = () => {}
    virtualizer.measureElement(node)
    await frame()
    node.remove()
    virtualizer.measureElement(null)
    await frame()
  },
}
scenarios['long-lived-virtualizer-replaced-scroll-element'] = {
  run: async () => {
    const own = createScroller()
    replaced ??= start(elementOptions(() => current)).virtualizer
    current?.remove()
    current = own
    replaced._willUpdate()
    current.scrollTop = 50
    await frame()
  },
}
let current: HTMLElement | null = null
let replaced: any
