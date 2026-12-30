import type { Scenario } from '../../src/types.ts'
import { createReactRoots, find, frame, type Mounted, until } from './shared/ui.ts'

export const packages = { '@tanstack/react-virtual': '3.15.4', react: '19.3.1', 'react-dom': '19.3.1' }
export const imports = [...Object.keys(packages), 'react-dom/client']

let react: any
let h: any
let lib: any
let roots: ReturnType<typeof createReactRoots>

export const load = async (importPackage: (name: string) => Promise<any>) => {
  lib = await importPackage('@tanstack/react-virtual')
  react = await importPackage('react')
  h = react.createElement
  const { flushSync } = await importPackage('react-dom')
  roots = createReactRoots((await importPackage('react-dom/client')).createRoot, flushSync)
}

interface Props {
  readonly options?: object
  readonly count?: number
  readonly version?: number
  readonly measured?: boolean
}

let latest: any
const rows = (virtualizer: any, measured?: boolean) =>
  virtualizer.getVirtualItems().map((item: any) =>
    h(
      'div',
      {
        key: item.key,
        'data-index': item.index,
        ref: measured ? virtualizer.measureElement : undefined,
        onClick: () => {},
        style: {
          position: 'absolute',
          top: 0,
          transform: `translateY(${item.start}px)`,
          height: measured ? 25 + (item.index % 3) : item.size,
        },
      },
      item.index,
    ),
  )

const List = ({ count = 100, measured, options, version }: Props) => {
  const parent = react.useRef(null)
  latest = lib.useVirtualizer({ count, getScrollElement: () => parent.current, estimateSize: () => 20, ...options })
  return h(
    'div',
    { ref: parent, key: version, 'data-scroller': '', style: { height: 100, width: 100, overflow: 'auto' } },
    h('div', { style: { height: latest.getTotalSize(), position: 'relative' } }, rows(latest, measured)),
  )
}

const WindowList = ({ count = 100 }: Props) => {
  latest = lib.useWindowVirtualizer({ count, estimateSize: () => 100, scrollMargin: 0 })
  return h('div', { style: { height: latest.getTotalSize(), position: 'relative' } }, rows(latest))
}

const ready = () => until(() => find('[data-index]'))
const scroll = async () => {
  find('[data-scroller]')!.scrollTop = 1000
  await until(() => !find('[data-index="0"]'))
}

const cases: Record<string, (mounted: Mounted) => Promise<unknown>> = {
  mount: async ({ render }) => {
    render(h(List))
    await ready()
  },
  scroll: async ({ render }) => {
    render(h(List))
    await ready()
    await scroll()
  },
  measured: async ({ render }) => {
    render(h(List, { measured: true }))
    await ready()
    await scroll()
    latest.scrollToIndex(80, { align: 'center' })
    await until(() => find('[data-index="80"]'))
  },
  'smooth-scroll-unmount-midway': async ({ render }) => {
    render(h(List, { measured: true }))
    await ready()
    latest.scrollToIndex(90, { behavior: 'smooth' })
    await frame()
  },
  'scroll-element-replaced': async ({ render }) => {
    render(h(List, { version: 1 }))
    await ready()
    render(h(List, { version: 2 }))
    await scroll()
  },
  'count-changes': async ({ render }) => {
    for (const count of [100, 0, 5, 1000]) {
      render(h(List, { count, measured: true }))
      await frame()
    }
  },
  'no-flush-sync': async ({ render }) => {
    render(h(List, { options: { useFlushSync: false, useScrollendEvent: true } }))
    await ready()
    await scroll()
  },
  disabled: async ({ render }) => {
    render(h(List))
    await ready()
    render(h(List, { options: { enabled: false } }))
    await frame()
  },
  window: async ({ render }) => {
    render(h(WindowList))
    await ready()
    window.scrollTo(0, 5000)
    await until(() => !find('[data-index="0"]'))
    window.scrollTo(0, 0)
    await ready()
  },
}

const cycle = async (run: (mounted: Mounted) => Promise<unknown>, mounted: Mounted) => {
  await run(mounted)
  mounted.unmount()
  latest = undefined
  await frame()
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, run] of Object.entries(cases)) {
  scenarios[name] = { run: () => cycle(run, roots.sharedRoot()) }
  scenarios[`${name}-own-root`] = { run: () => cycle(run, roots.ownRoot()) }
}
