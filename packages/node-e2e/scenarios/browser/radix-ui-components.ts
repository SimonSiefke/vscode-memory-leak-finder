import type { Scenario } from '../../src/types.ts'
import { click, createReactRoots, element, find, frame, type Mounted, pointer, press, task, until } from './shared/ui.ts'

export const packages = { 'radix-ui': '1.9.1', react: '19.3.1', 'react-dom': '19.3.1' }
export const imports = ['radix-ui', 'react', 'react-dom', 'react-dom/client']

let react: any
let h: any
let ui: any
let roots: ReturnType<typeof createReactRoots>
let portalContainer: HTMLElement

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ui = await importPackage('radix-ui')
  react = await importPackage('react')
  h = react.createElement
  const { flushSync } = await importPackage('react-dom')
  roots = createReactRoots((await importPackage('react-dom/client')).createRoot, flushSync)
  portalContainer = element()
}

const image = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='
const onClick = () => () => {}
const get = (selector: string) => until(() => find(selector))
const gone = (selector: string) => until(() => !find(selector))
const state = (selector: string, value: string) => until(() => find(selector)?.dataset.state === value)

interface Component {
  render(state?: number): unknown
  /** Interaction between mount and unmount. */
  act?(mounted: Mounted): Promise<unknown>
}

const form = (...children: unknown[]) => h('form', { onSubmit: (event: Event) => event.preventDefault() }, ...children)

const toast = (props: object = {}) => {
  const { Toast } = ui
  return h(
    Toast.Provider,
    { duration: 100_000 },
    h(
      Toast.Root,
      { 'data-toast': '', onClick: onClick(), ...props },
      h(Toast.Title, null, 'Title'),
      h(Toast.Description, null, 'Text'),
      h(Toast.Action, { altText: 'Undo' }, 'Undo'),
      h(Toast.Close, { 'data-close': '' }, 'Close'),
    ),
    h(Toast.Viewport, { 'data-viewport': '' }),
  )
}

const menu = () => {
  const Menu = ui.DropdownMenu
  const sub = (level: number): unknown =>
    h(
      Menu.Sub,
      null,
      h(Menu.SubTrigger, { 'data-sub': level, onClick: onClick() }, 'More'),
      h(
        Menu.Portal,
        null,
        h(Menu.SubContent, { 'data-sub-content': level }, h(Menu.Item, { 'data-sub-item': level }, 'Item'), level < 3 && sub(level + 1)),
      ),
    )
  return h(
    Menu.Root,
    null,
    h(Menu.Trigger, { 'data-menu': '' }, 'Open'),
    h(Menu.Portal, null, h(Menu.Content, { 'data-menu-content': '' }, h(Menu.Item, null, 'Item'), sub(1))),
  )
}

const openSubMenus = async (by: 'pointer' | 'keyboard', key = 'ArrowRight') => {
  pointer(await get('[data-menu]'), 'pointerdown')
  await get('[data-menu-content]')
  for (let level = 1; level <= 3; level++) {
    const trigger = await get(`[data-sub="${level}"]`)
    if (by === 'keyboard') {
      trigger.focus()
      press(trigger, key)
    } else {
      pointer(trigger, 'pointermove')
    }
    await get(`[data-sub-content="${level}"]`)
  }
}

const nested = () => {
  const { Dialog, Popover, Select } = ui
  const select = h(
    Select.Root,
    { defaultOpen: true, defaultValue: 'a' },
    h(Select.Trigger, null, h(Select.Value)),
    h(
      Select.Portal,
      null,
      h(
        Select.Content,
        { 'data-select': '', position: 'popper' },
        h(Select.Viewport, null, h(Select.Item, { value: 'a' }, h(Select.ItemText, null, 'A'))),
      ),
    ),
  )
  const popover = h(
    Popover.Root,
    { defaultOpen: true },
    h(Popover.Trigger, null, 'Open'),
    h(Popover.Portal, null, h(Popover.Content, { 'data-popover': '' }, select)),
  )
  return h(
    Dialog.Root,
    { defaultOpen: true },
    h(
      Dialog.Portal,
      null,
      h(Dialog.Overlay),
      h(
        Dialog.Content,
        { 'data-dialog': '', onClick: onClick() },
        h(Dialog.Title, null, 'Title'),
        h(Dialog.Description, null, 'Text'),
        popover,
      ),
    ),
  )
}

const slider = (props: object) => {
  const { Slider } = ui
  return form(
    h(
      Slider.Root,
      { name: 'range', 'data-slider': '', onValueChange: onClick(), ...props },
      h(Slider.Track, null, h(Slider.Range)),
      h(Slider.Thumb, { 'data-thumb': '' }),
      h(Slider.Thumb),
    ),
  )
}

const scrollArea = (type: string, height = 1000) => {
  const { ScrollArea } = ui
  return h(
    ScrollArea.Root,
    { type, scrollHideDelay: 10, 'data-area': '', onClick: onClick(), style: { width: 100, height: 100 } },
    h(
      ScrollArea.Viewport,
      { 'data-viewport': '', style: { width: '100%', height: '100%' } },
      h('div', { style: { width: 1000, height } }, 'Text'),
    ),
    ...['vertical', 'horizontal'].map((orientation) =>
      h(
        ScrollArea.Scrollbar,
        { key: orientation, orientation, 'data-scrollbar': orientation, style: { width: 10, height: 10 } },
        h(ScrollArea.Thumb, { 'data-thumb': orientation }),
      ),
    ),
    h(ScrollArea.Corner),
  )
}

const components: Record<string, Component> = {
  accordion: {
    render: () => {
      const { Accordion } = ui
      return h(
        Accordion.Root,
        { type: 'single', collapsible: true, defaultValue: 'a' },
        ...['a', 'b'].map((value) =>
          h(
            Accordion.Item,
            { key: value, value },
            h(Accordion.Header, null, h(Accordion.Trigger, { [`data-${value}`]: '', onClick: onClick() }, value)),
            h(Accordion.Content, { [`data-content-${value}`]: '' }, 'Text'),
          ),
        ),
      )
    },
    act: async () => {
      click(find('[data-b]')!)
      await state('[data-content-b]', 'open')
      press(find('[data-b]')!, 'ArrowUp')
    },
  },
  collapsible: {
    render: () => {
      const { Collapsible } = ui
      return h(
        Collapsible.Root,
        { 'data-root': '' },
        h(Collapsible.Trigger, { 'data-a': '', onClick: onClick() }, 'A'),
        h(Collapsible.Content, null, 'Text'),
      )
    },
    act: async () => {
      click(find('[data-a]')!)
      await state('[data-root]', 'open')
      click(find('[data-a]')!)
      await state('[data-root]', 'closed')
    },
  },
  tabs: {
    render: () => {
      const { Tabs } = ui
      return h(
        Tabs.Root,
        { defaultValue: 'a' },
        h(
          Tabs.List,
          null,
          ...['a', 'b'].map((value) => h(Tabs.Trigger, { key: value, value, [`data-${value}`]: '', onClick: onClick() }, value)),
        ),
        ...['a', 'b'].map((value) => h(Tabs.Content, { key: value, value }, 'Text')),
      )
    },
    act: async () => {
      find('[data-a]')!.focus()
      press(find('[data-a]')!, 'ArrowRight')
      await state('[data-b]', 'active')
    },
  },
  'checkbox-switch-in-form': {
    render: () => {
      const { Checkbox, Label, Switch } = ui
      return form(
        h(Label.Root, { htmlFor: 'check' }, 'Label'),
        h(Checkbox.Root, { id: 'check', name: 'check', 'data-a': '', onClick: onClick() }, h(Checkbox.Indicator, null, 'x')),
        h(Switch.Root, { name: 'switch', 'data-b': '', onClick: onClick() }, h(Switch.Thumb)),
      )
    },
    act: async () => {
      click(find('[data-a]')!)
      click(find('[data-b]')!)
      await state('[data-a]', 'checked')
      await state('[data-b]', 'checked')
      find('[data-a]')!.closest('form')!.reset()
    },
  },
  'radio-group': {
    render: () => {
      const { RadioGroup } = ui
      return form(
        h(
          RadioGroup.Root,
          { name: 'radio', defaultValue: 'a' },
          ...['a', 'b'].map((value) =>
            h(RadioGroup.Item, { key: value, value, [`data-${value}`]: '', onClick: onClick() }, h(RadioGroup.Indicator)),
          ),
        ),
      )
    },
    act: async () => {
      find('[data-a]')!.focus()
      press(find('[data-a]')!, 'ArrowDown')
      await until(() => document.activeElement === find('[data-b]'))
      click(find('[data-b]')!)
      await state('[data-b]', 'checked')
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown' }))
    },
  },
  'toolbar-toggle-group': {
    render: () => {
      const { Toggle, Toolbar } = ui
      return h(
        Toolbar.Root,
        null,
        h(Toolbar.Button, { 'data-a': '', onClick: onClick() }, 'A'),
        h(Toolbar.Separator),
        h(
          Toolbar.ToggleGroup,
          { type: 'multiple' },
          h(Toolbar.ToggleItem, { value: 'x', 'data-b': '' }, 'X'),
          h(Toolbar.ToggleItem, { value: 'y' }, 'Y'),
        ),
        h(Toggle.Root, { onPressedChange: onClick() }, 'T'),
        h(Toolbar.Link, { href: '#' }, 'Link'),
      )
    },
    act: async () => {
      find('[data-a]')!.focus()
      press(find('[data-a]')!, 'ArrowRight')
      await until(() => document.activeElement === find('[data-b]'))
      click(find('[data-b]')!)
      await state('[data-b]', 'on')
    },
  },
  'slider-keyboard': {
    render: () => slider({ defaultValue: [10, 50] }),
    act: async () => {
      find('[data-thumb]')!.focus()
      press(find('[data-thumb]')!, 'ArrowRight')
      await until(() => find('[data-thumb]')!.getAttribute('aria-valuenow') === '11')
    },
  },
  'slider-unmount-while-dragging': {
    render: () => slider({ defaultValue: [10, 50], style: { width: 100, display: 'block' } }),
    act: async () => {
      // A synthetic pointer can't be captured.
      find('[data-slider]')!.setPointerCapture = () => {}
      pointer(find('[data-slider]')!, 'pointerdown', { clientX: 30 })
      pointer(find('[data-slider]')!, 'pointermove', { clientX: 40 })
      await task()
    },
  },
  'scroll-area-hover': {
    render: () => scrollArea('hover'),
    act: async () => {
      find('[data-area]')!.dispatchEvent(new PointerEvent('pointerenter'))
      await get('[data-scrollbar=vertical]')
    },
  },
  'scroll-area-unmount-while-scrolling': {
    render: () => scrollArea('scroll'),
    act: async () => {
      find('[data-viewport]')!.scrollTop = 50
      await get('[data-scrollbar=vertical]')
    },
  },
  'scroll-area-auto-resize': {
    render: (step = 0) => scrollArea('auto', step ? 10 : 1000),
    act: async ({ render }) => {
      await get('[data-scrollbar=vertical]')
      render(components['scroll-area-auto-resize'].render(1))
      await gone('[data-scrollbar=vertical]')
    },
  },
  'scroll-area-unmount-while-dragging': {
    render: () => scrollArea('always'),
    act: async () => {
      const scrollbar = await get('[data-scrollbar=vertical]')
      const thumb = await get('[data-thumb=vertical]')
      thumb.setPointerCapture = scrollbar.setPointerCapture = () => {}
      pointer(thumb, 'pointerdown', { clientY: 5 })
      pointer(thumb, 'pointermove', { clientY: 20 })
      await task()
    },
  },
  'avatar-loaded': {
    render: () => {
      const { Avatar } = ui
      return h(
        Avatar.Root,
        { onClick: onClick() },
        h(Avatar.Image, { src: image, 'data-image': '', onLoadingStatusChange: () => {} }),
        h(Avatar.Fallback, null, 'A'),
      )
    },
    act: () => get('[data-image]'),
  },
  'avatar-unmount-while-loading': {
    render: () => {
      const { Avatar } = ui
      return h(
        Avatar.Root,
        { onClick: onClick() },
        h(Avatar.Image, { src: `/missing-${Math.random()}.png`, onLoadingStatusChange: () => {} }),
        h(Avatar.Fallback, { delayMs: 100_000 }, 'A'),
      )
    },
  },
  'form-validation': {
    render: () => {
      const { Form } = ui
      return h(
        Form.Root,
        { onSubmit: (event: Event) => event.preventDefault() },
        h(
          Form.Field,
          { name: 'email' },
          h(Form.Label, null, 'Email'),
          h(Form.Control, { type: 'email', required: true, onChange: onClick() }),
          h(Form.Message, { match: 'valueMissing', 'data-message': '' }, 'Missing'),
          h(Form.Message, { match: async () => false }, 'Custom'),
          h(Form.ValidityState, null, () => null),
        ),
        h(Form.Submit, { 'data-submit': '' }, 'Send'),
      )
    },
    act: async () => {
      find('[data-submit]')!.click()
      await get('[data-message]')
    },
  },
  'one-time-password': {
    render: () => {
      const { unstable_OneTimePasswordField: Field } = ui
      return form(
        h(
          Field.Root,
          { onValueChange: onClick(), name: 'code' },
          ...[0, 1, 2].map((key) => h(Field.Input, { key, 'data-input': key })),
          h(Field.HiddenInput),
        ),
      )
    },
    act: async () => {
      find('[data-input="0"]')!.focus()
      document.execCommand('insertText', false, '1')
      await task()
    },
  },
  'password-toggle': {
    render: () => {
      const { unstable_PasswordToggleField: Field } = ui
      return form(
        h(
          Field.Root,
          null,
          h(Field.Input, { 'data-input': '', onChange: onClick() }),
          h(Field.Toggle, null, h(Field.Icon, { visible: h('i'), hidden: h('b') })),
        ),
      )
    },
    act: async () => {
      click(find('form button')!)
      await until(() => find('[data-input]')!.getAttribute('type') === 'text')
    },
  },
  'progress-static': {
    render: () => {
      const { AccessibleIcon, AspectRatio, Progress, Separator } = ui
      return h(
        AspectRatio.Root,
        { ratio: 2, onClick: onClick() },
        h(Progress.Root, { value: 10 }, h(Progress.Indicator)),
        h(Separator.Root),
        h(AccessibleIcon.Root, { label: 'Icon' }, h('i')),
      )
    },
  },
  'toast-close-button': {
    render: () => toast(),
    act: async () => {
      click(await get('[data-close]'))
      await gone('[data-toast]')
    },
  },
  'toast-escape': {
    render: () => toast(),
    act: async () => {
      const root = await get('[data-toast]')
      root.focus()
      press(root, 'Escape')
      await gone('[data-toast]')
    },
  },
  'toast-expired': { render: () => toast({ duration: 10 }), act: () => gone('[data-toast]') },
  'toast-swipe': {
    render: () => toast({ onSwipeEnd: () => {} }),
    act: async () => {
      const root = await get('[data-toast]')
      root.setPointerCapture = () => {}
      pointer(root, 'pointerdown', { clientX: 0 })
      pointer(root, 'pointermove', { clientX: 60 })
      pointer(root, 'pointerup', { clientX: 60 })
      await gone('[data-toast]')
    },
  },
  'toast-unmount-while-paused': {
    render: () => toast(),
    act: async () => {
      pointer(await get('[data-viewport]'), 'pointermove')
      window.dispatchEvent(new Event('blur'))
      await get('[data-toast]')
    },
  },
  'toast-unmount-open': { render: () => toast(), act: () => get('[data-toast]') },
  'submenu-pointer': { render: menu, act: () => openSubMenus('pointer') },
  'submenu-keyboard': {
    render: menu,
    act: async () => {
      await openSubMenus('keyboard')
      for (let level = 3; level > 0; level--) {
        press(find(`[data-sub-item="${level}"]`)!, 'ArrowLeft')
        await gone(`[data-sub-content="${level}"]`)
      }
      press(await get('[data-menu-content]'), 'Escape')
      await gone('[data-menu-content]')
    },
  },
  'submenu-select-item': {
    render: menu,
    act: async () => {
      await openSubMenus('keyboard')
      click(find('[data-sub-item="3"]')!)
      await gone('[data-menu-content]')
    },
  },
  'submenu-right-to-left': {
    render: () => h(ui.Direction.Provider, { dir: 'rtl' }, menu()),
    act: () => openSubMenus('keyboard', 'ArrowLeft'),
  },
  'nested-layers-escape': {
    render: nested,
    act: async () => {
      await get('[data-select]')
      while (find('[data-dialog]')) {
        press(document.activeElement ?? document.body, 'Escape')
        await task()
      }
    },
  },
  'nested-layers-unmount': { render: nested, act: () => get('[data-select]') },
  'portal-into-container': {
    render: () => {
      const { Popover } = ui
      return h(
        Popover.Root,
        { defaultOpen: true },
        h(Popover.Trigger, null, 'Open'),
        h(Popover.Portal, { container: portalContainer }, h(Popover.Content, { 'data-popover': '', onClick: onClick() }, 'Text')),
      )
    },
    act: () => get('[data-popover]'),
  },
  'slot-merges-refs': {
    render: () =>
      h(ui.Slot.Root, { ref: () => () => {}, onClick: onClick() }, h('button', { ref: () => () => {}, onClick: onClick() }, 'A')),
  },
}

const cycle = async ({ act, render }: Component, mounted: Mounted) => {
  mounted.render(render())
  await act?.(mounted)
  mounted.unmount()
  await gone('[data-toast],[data-dialog],[data-menu-content],[data-popover],[data-select]')
  await frame()
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, component] of Object.entries(components)) {
  scenarios[name] = { run: () => cycle(component, roots.sharedRoot()) }
  scenarios[`${name}-own-root`] = { run: () => cycle(component, roots.ownRoot()) }
}
// Hiding an activity runs all effect cleanups and keeps the tree.
for (const name of ['nested-layers-unmount', 'submenu-keyboard', 'toast-unmount-open', 'scroll-area-unmount-while-dragging']) {
  const { act, render } = components[name]
  scenarios[`${name}-hidden-activity`] = {
    run: () =>
      cycle(
        {
          render: () => h(react.Activity, { mode: 'visible' }, render()),
          act: async (mounted) => {
            await act?.(mounted)
            mounted.render(h(react.Activity, { mode: 'hidden' }, render()))
            await frame()
          },
        },
        roots.sharedRoot(),
      ),
  }
}
