import type { Scenario } from '../../src/types.ts'
import { click, createReactRoots, element, find, frame, type Mounted, mouse, pointer, press, task, until } from './shared/ui.ts'

export const packages = { 'radix-ui': '1.9.1', react: '19.3.1', 'react-dom': '19.3.1' }
export const imports = ['radix-ui', 'react', 'react-dom', 'react-dom/client']

let h: any
let ui: any
let roots: ReturnType<typeof createReactRoots>
let outside: HTMLElement
// Other scenarios of the group keep components mounted.
let current: HTMLElement

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ui = await importPackage('radix-ui')
  h = (await importPackage('react')).createElement
  const { flushSync } = await importPackage('react-dom')
  roots = createReactRoots((await importPackage('react-dom/client')).createRoot, flushSync)
  document.head.appendChild(document.createElement('style')).textContent = `
    @keyframes fade-out { from { opacity: 1 } to { opacity: 0 } }
    [data-animated][data-state=closed] { animation: fade-out 30ms }
    [data-endless][data-state=closed] { animation: fade-out 100s }`
  outside = element('button', 'position:fixed;right:0;bottom:0')
}

interface Options {
  readonly root?: object
  readonly content?: object
}

interface Overlay {
  render(options: Options): unknown
  open(): void
  /** The way a user closes it from the inside. */
  close(): void
  readonly endings?: readonly string[]
}

const trigger = () => current.querySelector<HTMLElement>('[data-trigger]')!
const content = () => find('[data-content]')
const triggerProps = () => ({ 'data-trigger': '', onClick: () => {} })
const contentProps = (extra: object = {}) => ({ 'data-content': '', onClick: () => {}, ...extra })
const clickTrigger = () => click(trigger())
const clickItem = () => click(find('[data-item]')!)
const hover = (target: HTMLElement) => {
  pointer(target, 'pointerover')
  pointer(target, 'pointerenter', { bubbles: false })
  pointer(target, 'pointermove')
}
const leave = (target: HTMLElement) => {
  pointer(target, 'pointerout', { relatedTarget: document.body })
  pointer(target, 'pointerleave', { bubbles: false, relatedTarget: document.body })
}

const menuItems = (Menu: any) => [
  h(Menu.Label, { key: 1 }, 'Label'),
  h(Menu.Item, { key: 2, 'data-item': '', onSelect: () => {} }, 'Item'),
  h(Menu.CheckboxItem, { key: 3, checked: true, onCheckedChange: () => {} }, h(Menu.ItemIndicator, null, 'x'), 'Check'),
  h(Menu.RadioGroup, { key: 4, value: 'a', onValueChange: () => {} }, h(Menu.RadioItem, { value: 'a' }, 'A')),
  h(Menu.Separator, { key: 5 }),
  h(
    Menu.Sub,
    { key: 6 },
    h(Menu.SubTrigger, { 'data-sub-trigger': '' }, 'More'),
    h(Menu.Portal, null, h(Menu.SubContent, { 'data-sub-content': '', onClick: () => {} }, h(Menu.Item, { 'data-sub-item': '' }, 'Sub'))),
  ),
  h(Menu.Arrow, { key: 7 }),
]

const dialog = (name: 'Dialog' | 'AlertDialog', rootProps: object = {}): Overlay => ({
  render: ({ content, root }) => {
    const Dialog = ui[name]
    return h(
      Dialog.Root,
      { ...rootProps, ...root },
      h(Dialog.Trigger, triggerProps(), 'Open'),
      h(
        Dialog.Portal,
        null,
        h(Dialog.Overlay, null),
        h(
          Dialog.Content,
          contentProps(content),
          h(Dialog.Title, null, 'Title'),
          h(Dialog.Description, null, 'Text'),
          h('input'),
          h(name === 'Dialog' ? Dialog.Close : Dialog.Cancel, { 'data-item': '' }, 'Close'),
        ),
      ),
    )
  },
  open: clickTrigger,
  close: clickItem,
})

const popover = (rootProps: object = {}): Overlay => ({
  render: ({ content, root }) => {
    const { Popover } = ui
    return h(
      Popover.Root,
      { ...rootProps, ...root },
      h(Popover.Anchor, null, h(Popover.Trigger, triggerProps(), 'Open')),
      h(Popover.Portal, null, h(Popover.Content, contentProps(content), h(Popover.Close, { 'data-item': '' }, 'Close'), h(Popover.Arrow))),
    )
  },
  open: clickTrigger,
  close: clickItem,
})

const dropdownMenu = (rootProps: object = {}): Overlay => ({
  render: ({ content, root }) => {
    const Menu = ui.DropdownMenu
    return h(
      Menu.Root,
      { ...rootProps, ...root },
      h(Menu.Trigger, triggerProps(), 'Open'),
      h(Menu.Portal, null, h(Menu.Content, contentProps(content), menuItems(Menu))),
    )
  },
  open: () => pointer(trigger(), 'pointerdown'),
  close: clickItem,
})

const uncontrolled = [
  'escape',
  'outside',
  'inside',
  'animated',
  'unmount-open',
  'unmount-closing',
  'reopen-while-closing',
  'content-removed',
]

const overlays: Record<string, Overlay> = {
  dialog: dialog('Dialog'),
  'dialog-non-modal': dialog('Dialog', { modal: false }),
  'alert-dialog': { ...dialog('AlertDialog'), endings: uncontrolled.filter((ending) => ending !== 'outside') },
  popover: popover(),
  'popover-modal': popover({ modal: true }),
  'dropdown-menu': dropdownMenu(),
  'dropdown-menu-non-modal': dropdownMenu({ modal: false }),
  'context-menu': {
    render: ({ content, root }) => {
      const Menu = ui.ContextMenu
      return h(
        Menu.Root,
        root,
        h(Menu.Trigger, triggerProps(), 'Area'),
        h(Menu.Portal, null, h(Menu.Content, contentProps(content), menuItems(Menu))),
      )
    },
    open: () => mouse(trigger(), 'contextmenu', { button: 2, clientX: 10, clientY: 10 }),
    close: clickItem,
  },
  menubar: {
    render: ({ content }) => {
      const Menu = ui.Menubar
      return h(
        Menu.Root,
        null,
        ...['a', 'b'].map((key) =>
          h(
            Menu.Menu,
            { key, value: key },
            h(Menu.Trigger, key === 'a' ? triggerProps() : { 'data-other': '' }, key),
            h(Menu.Portal, null, h(Menu.Content, contentProps(content), menuItems(Menu))),
          ),
        ),
      )
    },
    open: () => pointer(trigger(), 'pointerdown'),
    close: clickItem,
  },
  select: {
    render: ({ content, root }) => {
      const { Select } = ui
      return h(
        Select.Root,
        { ...root, defaultValue: 'a' },
        h(Select.Trigger, triggerProps(), h(Select.Value, { placeholder: 'Pick' }), h(Select.Icon)),
        h(
          Select.Portal,
          null,
          h(
            Select.Content,
            contentProps(content),
            h(Select.ScrollUpButton),
            h(
              Select.Viewport,
              null,
              h(
                Select.Group,
                null,
                h(Select.Label, null, 'Group'),
                ...['a', 'b', 'c'].map((value) =>
                  h(
                    Select.Item,
                    { key: value, value, ...(value === 'b' && { 'data-item': '' }) },
                    h(Select.ItemText, null, value),
                    h(Select.ItemIndicator),
                  ),
                ),
              ),
            ),
            h(Select.ScrollDownButton),
          ),
        ),
      )
    },
    open: () => pointer(trigger(), 'pointerdown', { button: 0 }),
    close: () => {
      const item = find('[data-item]')!
      item.focus()
      press(item, 'Enter')
    },
    // The content has no exit animation.
    endings: ['escape', 'outside', 'inside', 'window-blur', 'unmount-open', 'content-removed'],
  },
  'select-popper': {
    render: (options) => overlays.select.render({ ...options, content: { position: 'popper', ...options.content } }),
    open: () => overlays.select.open(),
    close: () => overlays.select.close(),
    endings: ['escape', 'outside', 'inside', 'window-blur', 'unmount-open', 'content-removed'],
  },
  tooltip: {
    render: ({ content, root }) => {
      const { Tooltip } = ui
      return h(
        Tooltip.Provider,
        { delayDuration: 0, skipDelayDuration: 0 },
        h(
          Tooltip.Root,
          root,
          h(Tooltip.Trigger, triggerProps(), 'Hover'),
          h(Tooltip.Portal, null, h(Tooltip.Content, contentProps(content), 'Text', h(Tooltip.Arrow))),
        ),
      )
    },
    open: () => {
      // After Escape, a tooltip opens again only when the pointer has left the trigger.
      pointer(trigger(), 'pointerout')
      hover(trigger())
    },
    close: () => trigger().click(),
    endings: uncontrolled.filter((ending) => ending !== 'inside'),
  },
  'hover-card': {
    render: ({ content, root }) => {
      const { HoverCard } = ui
      return h(
        HoverCard.Root,
        { openDelay: 0, closeDelay: 0, ...root },
        h(HoverCard.Trigger, triggerProps(), 'Hover'),
        h(HoverCard.Portal, null, h(HoverCard.Content, contentProps(content), 'Text', h(HoverCard.Arrow))),
      )
    },
    open: () => hover(trigger()),
    close: () => leave(trigger()),
  },
  'navigation-menu': {
    render: ({ content }) => {
      const Menu = ui.NavigationMenu
      return h(
        Menu.Root,
        { delayDuration: 0 },
        h(
          Menu.List,
          null,
          ...['a', 'b'].map((value) =>
            h(
              Menu.Item,
              { key: value, value },
              h(Menu.Trigger, value === 'a' ? triggerProps() : { 'data-other': '' }, value),
              h(
                Menu.Content,
                value === 'a' ? contentProps(content) : { onClick: () => {} },
                h(Menu.Link, { href: '#', 'data-item': '' }, 'Link'),
              ),
            ),
          ),
          h(Menu.Indicator),
        ),
        h(Menu.Viewport),
      )
    },
    open: () => trigger().click(),
    close: () => trigger().click(),
    endings: ['escape', 'outside', 'inside', 'unmount-open'],
  },
}

const repeatUntil = (action: () => void, check: () => unknown) => {
  let next = 0
  return until(() => {
    if (check()) return true
    if (performance.now() > next) {
      action()
      next = performance.now() + 200
    }
    return check()
  })
}

const open = async (overlay: Overlay, { container }: Mounted) => {
  current = container
  await repeatUntil(
    () => overlay.open(),
    () => content(),
  )
  // Outside events are observed from the next task on.
  await task()
}

const escape = () => press(document.activeElement ?? document.body, 'Escape')
const closed = () => !content()
const pressOutside = () => {
  pointer(outside, 'pointerdown')
  outside.click()
}

const endings: Record<string, (overlay: Overlay, mounted: Mounted) => Promise<unknown>> = {
  escape: () => repeatUntil(escape, closed),
  outside: () => repeatUntil(pressOutside, closed),
  inside: async (overlay) => {
    overlay.close()
    await until(closed)
  },
  'window-blur': async () => {
    window.dispatchEvent(new Event('blur'))
    await until(closed)
  },
  animated: async (overlay, { render }) => {
    render(overlay.render({ content: { 'data-animated': '' } }))
    escape()
    await until(closed)
  },
  'unmount-open': async () => {},
  'unmount-closing': async (overlay, { render }) => {
    render(overlay.render({ content: { 'data-endless': '' } }))
    escape()
    await until(() => content()?.dataset.state === 'closed')
  },
  'reopen-while-closing': async (overlay, { render }) => {
    render(overlay.render({ content: { 'data-endless': '' } }))
    escape()
    await until(() => content()?.dataset.state === 'closed')
    render(overlay.render({ root: { open: true } }))
    await until(() => content() && content()!.dataset.state !== 'closed')
    render(overlay.render({ root: { open: false } }))
    await until(closed)
  },
  'content-removed': async (_, { render }) => {
    render(h('div', { onClick: () => {} }, 'Replaced'))
    await until(closed)
  },
}

const cycle = async (overlay: Overlay, ending: string, mounted: Mounted) => {
  mounted.render(overlay.render({}))
  await open(overlay, mounted)
  await endings[ending](overlay, mounted)
  mounted.unmount()
  await until(closed)
  await frame()
}

export const scenarios: Record<string, Scenario> = {}

for (const [name, overlay] of Object.entries(overlays)) {
  // The context menu, menubar and navigation menu have no open prop.
  const controllable = !['context-menu', 'menubar', 'navigation-menu'].includes(name)
  for (const ending of overlay.endings ?? uncontrolled) {
    if (ending === 'reopen-while-closing' && !controllable) continue
    scenarios[`${name}-${ending}`] = { run: () => cycle(overlay, ending, roots.sharedRoot()) }
  }
  scenarios[`${name}-own-root`] = { run: () => cycle(overlay, 'unmount-open', roots.ownRoot()) }
  let mounted: Mounted | undefined
  scenarios[`${name}-stays-mounted`] = {
    run: async () => {
      mounted ??= roots.ownRoot()
      mounted.render(overlay.render({}))
      await open(overlay, mounted)
      await repeatUntil(escape, closed)
    },
    teardown: () => mounted?.unmount(),
  }
}
