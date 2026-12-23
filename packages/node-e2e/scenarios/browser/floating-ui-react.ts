import type { Scenario } from '../../src/types.ts'
import { click, createReactRoots, element, find, frame, type Mounted, mouse, pointer, press, task, until } from './shared/ui.ts'

export const packages = { '@floating-ui/react': '0.27.20', react: '19.3.1', 'react-dom': '19.3.1' }
export const imports = ['@floating-ui/react', 'react', 'react-dom', 'react-dom/client']

let react: any
let h: any
let ui: any
let roots: ReturnType<typeof createReactRoots>
let outside: HTMLElement

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ui = await importPackage('@floating-ui/react')
  react = await importPackage('react')
  h = react.createElement
  const { flushSync } = await importPackage('react-dom')
  roots = createReactRoots((await importPackage('react-dom/client')).createRoot, flushSync)
  outside = element('button', 'position:fixed;right:0;bottom:0')
}

const reference = () => find('[data-reference]')!
const floating = () => find('[data-floating]')
const opened = () => until(floating)
const closed = () => until(() => !floating())
const escape = () => press(document.activeElement ?? document.body, 'Escape')

const enter = (target: HTMLElement) => {
  pointer(target, 'pointerover')
  pointer(target, 'pointerenter', { bubbles: false })
  mouse(target, 'mouseover')
  mouse(target, 'mouseenter', { bubbles: false })
  mouse(target, 'mousemove', { movementX: 5 })
}
const leave = (target: HTMLElement) => {
  pointer(target, 'pointerout', { relatedTarget: outside })
  mouse(target, 'mouseout', { relatedTarget: outside })
  mouse(target, 'mouseleave', { bubbles: false, relatedTarget: outside })
}

interface PopupProps {
  /** Hook calls that return the interactions. */
  readonly interactions?: (context: any) => unknown[]
  readonly options?: object
  readonly wrap?: (floating: unknown, context: any) => unknown
  readonly children?: (context: any) => unknown
  readonly transition?: number
}

const Popup = ({ children, interactions, options, transition, wrap = (node) => h(ui.FloatingPortal, null, node) }: PopupProps) => {
  const [open, setOpen] = react.useState(false)
  const arrow = react.useRef(null)
  const { context, floatingStyles, refs } = ui.useFloating({
    open,
    onOpenChange: setOpen,
    whileElementsMounted: ui.autoUpdate,
    middleware: [ui.offset(5), ui.flip(), ui.shift(), ui.arrow({ element: arrow })],
    ...options,
  })
  const { getFloatingProps, getReferenceProps } = ui.useInteractions(interactions?.(context) ?? [])
  const { isMounted, styles } = ui.useTransitionStyles(context, { duration: transition ?? 0 })
  return h(
    react.Fragment,
    null,
    h('button', { ref: refs.setReference, 'data-reference': '', ...getReferenceProps({ onClick: () => {} }) }, 'Open'),
    isMounted &&
      wrap(
        h(
          'div',
          {
            ref: refs.setFloating,
            'data-floating': '',
            tabIndex: -1,
            ...getFloatingProps({ onClick: () => {} }),
            style: { ...floatingStyles, ...styles },
          },
          h(ui.FloatingArrow, { ref: arrow, context }),
          children?.(context) ?? h('input'),
        ),
        context,
      ),
  )
}

const clickable = (context: any) => [ui.useClick(context), ui.useDismiss(context), ui.useRole(context)]
const clickReference = () => {
  reference().focus()
  click(reference())
}

const List = ({ virtual = false }) => {
  const [active, setActive] = react.useState(0)
  const items = react.useRef([])
  const labels = react.useRef(['Apple', 'Banana'])
  return h(Popup, {
    interactions: (context: any) => [
      ...clickable(context),
      ui.useListNavigation(context, { listRef: items, activeIndex: active, onNavigate: setActive, loop: true, virtual }),
      ui.useTypeahead(context, { listRef: labels, activeIndex: active, onMatch: setActive }),
    ],
    wrap: (node, context) => h(ui.FloatingPortal, null, h(ui.FloatingFocusManager, { context, modal: false }, node)),
    children: () =>
      h(
        ui.FloatingList,
        { elementsRef: items, labelsRef: labels },
        ...labels.current.map((label: string, index: number) =>
          h(
            'button',
            {
              key: label,
              'data-item': index,
              tabIndex: active === index ? 0 : -1,
              ref: (node: unknown) => void (items.current[index] = node),
            },
            label,
          ),
        ),
      ),
  } satisfies PopupProps)
}

const TreeNode = ({ level }: { level: number }) => {
  const nodeId = ui.useFloatingNodeId()
  return h(
    ui.FloatingNode,
    { id: nodeId },
    h(Popup, {
      options: { nodeId },
      interactions: (context: any) => [ui.useClick(context), ui.useDismiss(context, { bubbles: true })],
      wrap: (node, context) => h(ui.FloatingPortal, null, h(ui.FloatingFocusManager, { context }, node)),
      children: () => (level < 3 ? h(TreeNode, { level: level + 1 }) : h('i', { 'data-deepest': '' })),
    } satisfies PopupProps),
  )
}

const InnerSelect = () => {
  const list = react.useRef([])
  const overflow = react.useRef(null)
  const [offset, onChange] = react.useState(0)
  return h(Popup, {
    options: { middleware: [ui.inner({ listRef: list, index: 0, offset, overflowRef: overflow })] },
    interactions: (context: any) => [
      ui.useClick(context),
      ui.useDismiss(context),
      ui.useInnerOffset(context, { onChange, overflowRef: overflow }),
    ],
    children: () => h('div', { ref: (node: unknown) => void ((list.current as unknown[])[0] = node), style: { height: 500 } }, 'Item'),
  } satisfies PopupProps)
}

const manager =
  (props: object) =>
  (node: unknown, context: any): unknown =>
    h(ui.FloatingPortal, null, h(ui.FloatingOverlay, { lockScroll: true }, h(ui.FloatingFocusManager, { context, ...props }, node)))

const popup = (props: PopupProps) => () => h(Popup, props)
const hover = (options: () => object) => popup({ interactions: (context) => [ui.useHover(context, options())] })

interface Case {
  render(): unknown
  open(): void
  close?(): unknown
}

const cases: Record<string, Case> = {
  'click-escape': { render: popup({ interactions: clickable }), open: clickReference, close: escape },
  'click-outside-press': { render: popup({ interactions: clickable }), open: clickReference, close: () => click(outside) },
  'click-toggle': { render: popup({ interactions: clickable }), open: clickReference, close: clickReference },
  'click-ancestor-scroll': {
    render: popup({ interactions: (context) => [ui.useClick(context), ui.useDismiss(context, { ancestorScroll: true })] }),
    open: clickReference,
    close: () => window.dispatchEvent(new Event('scroll')),
  },
  'click-unmount-open': { render: popup({ interactions: clickable }), open: clickReference },
  'click-mousedown-no-portal': {
    render: popup({
      interactions: (context) => [ui.useClick(context, { event: 'mousedown' }), ui.useDismiss(context)],
      wrap: (node) => node,
    }),
    open: clickReference,
    close: escape,
  },
  'hover-leave': { render: hover(() => ({})), open: () => enter(reference()), close: () => leave(reference()) },
  'hover-delay': { render: hover(() => ({ delay: 5 })), open: () => enter(reference()), close: () => leave(reference()) },
  'hover-rest': {
    render: hover(() => ({ restMs: 5, delay: { open: 100_000 } })),
    open: () => enter(reference()),
    close: () => leave(reference()),
  },
  'hover-safe-polygon-unmount': { render: hover(() => ({ handleClose: ui.safePolygon() })), open: () => enter(reference()) },
  'hover-safe-polygon-leave': {
    render: hover(() => ({ handleClose: ui.safePolygon({ blockPointerEvents: true, buffer: 1 }) })),
    open: () => enter(reference()),
    close: () => {
      leave(reference())
      mouse(outside, 'mousemove', { clientX: 5000, clientY: 5000 })
    },
  },
  'hover-safe-polygon-unmount-after-leave': {
    render: hover(() => ({ handleClose: ui.safePolygon({ blockPointerEvents: true }) })),
    open: () => enter(reference()),
    close: () => {
      leave(reference())
      return true
    },
  },
  focus: {
    render: popup({ interactions: (context) => [ui.useFocus(context, { visibleOnly: false })] }),
    open: () => reference().focus(),
    close: () => outside.focus(),
  },
  'client-point': {
    render: popup({ interactions: (context) => [ui.useHover(context), ui.useClientPoint(context)] }),
    open: () => enter(reference()),
    close: () => leave(reference()),
  },
  'focus-manager-modal': { render: popup({ interactions: clickable, wrap: manager({}) }), open: clickReference, close: escape },
  'focus-manager-modal-unmount': { render: popup({ interactions: clickable, wrap: manager({}) }), open: clickReference },
  'focus-manager-guards': {
    render: popup({ interactions: clickable, wrap: manager({ modal: false, closeOnFocusOut: true, visuallyHiddenDismiss: true }) }),
    open: clickReference,
    // The portal closes it when the focus reaches the guard behind it.
    close: () => [...document.querySelectorAll<HTMLElement>('[data-type=outside]')].at(-1)!.focus(),
  },
  'focus-manager-outside-inert': {
    render: popup({ interactions: clickable, wrap: manager({ outsideElementsInert: true, returnFocus: false }) }),
    open: clickReference,
    close: escape,
  },
  transition: { render: popup({ interactions: clickable, transition: 20 }), open: clickReference, close: escape },
  'transition-unmount-while-closing': {
    render: popup({ interactions: clickable, transition: 100_000 }),
    open: clickReference,
    close: () => {
      escape()
      return true
    },
  },
  'list-navigation': {
    render: () => h(List),
    open: clickReference,
    close: () => {
      press(document.activeElement!, 'ArrowDown')
      press(document.activeElement!, 'b')
      escape()
    },
  },
  'list-navigation-virtual-unmount': { render: () => h(List, { virtual: true }), open: () => press(reference(), 'ArrowDown') },
  'inner-offset': { render: () => h(InnerSelect), open: clickReference, close: escape },
  tree: { render: () => h(ui.FloatingTree, null, h(TreeNode, { level: 1 })), open: clickReference, close: escape },
  'delay-group': {
    render: () =>
      h(
        ui.FloatingDelayGroup,
        { delay: 0 },
        h(Popup, { interactions: (context: any) => (ui.useDelayGroup(context), [ui.useHover(context)]) } satisfies PopupProps),
      ),
    open: () => enter(reference()),
    close: () => leave(reference()),
  },
  'next-delay-group': {
    render: () =>
      h(
        ui.NextFloatingDelayGroup,
        { delay: 0 },
        h(Popup, { interactions: (context: any) => (ui.useNextDelayGroup(context), [ui.useHover(context)]) } satisfies PopupProps),
      ),
    open: () => enter(reference()),
    close: () => leave(reference()),
  },
}

const cycle = async ({ close, open, render }: Case, mounted: Mounted) => {
  mounted.render(render())
  await task()
  open()
  await opened()
  // Dismiss listeners are added after opening.
  await frame()
  await task()
  if (close && close() !== true) await closed()
  mounted.unmount()
  await closed()
  await frame()
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, value] of Object.entries(cases)) {
  scenarios[name] = { run: () => cycle(value, roots.sharedRoot()) }
  scenarios[`${name}-own-root`] = { run: () => cycle(value, roots.ownRoot()) }
}

scenarios['tree-nested-unmount'] = {
  run: async () => {
    const mounted = roots.sharedRoot()
    mounted.render(cases.tree.render())
    while (!find('[data-deepest]')) {
      const triggers = document.querySelectorAll<HTMLElement>('[data-reference]')
      const count = triggers.length
      click(triggers[count - 1])
      await until(() => find('[data-deepest]') || document.querySelectorAll('[data-reference]').length > count)
    }
    mounted.unmount()
    await closed()
  },
}

scenarios['composite'] = {
  run: async () => {
    const mounted = roots.sharedRoot()
    mounted.render(h(ui.Composite, null, ...[0, 1].map((key) => h(ui.CompositeItem, { key, 'data-item': key, onClick: () => {} }, key))))
    find('[data-item="0"]')!.focus()
    press(find('[data-item="0"]')!, 'ArrowRight')
    await task()
    mounted.unmount()
    await frame()
  },
}

const Merged = () => {
  const [node, setNode] = react.useState(null)
  const ref = ui.useMergeRefs([setNode, () => () => {}])
  const id = ui.useId()
  return h('div', { ref, id, onClick: () => {} }, node && h(ui.FloatingPortal, { root: node }, h('i')))
}
scenarios['portal-root-merge-refs'] = {
  run: async () => {
    const mounted = roots.sharedRoot()
    mounted.render(h(Merged))
    await frame()
    mounted.unmount()
    await frame()
  },
}
