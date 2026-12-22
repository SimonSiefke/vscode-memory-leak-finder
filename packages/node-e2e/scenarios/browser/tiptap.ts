import type { Scenario } from '../../src/types.ts'
import { element, find, frame, press, task, until } from './shared/ui.ts'

export const packages = {
  '@tiptap/core': '3.35.3',
  '@tiptap/pm': '3.35.3',
  '@tiptap/starter-kit': '3.35.3',
  '@tiptap/suggestion': '3.35.3',
  '@tiptap/extensions': '3.35.3',
  '@tiptap/extension-bubble-menu': '3.35.3',
  '@tiptap/extension-floating-menu': '3.35.3',
  '@tiptap/extension-image': '3.35.3',
  '@tiptap/extension-mention': '3.35.3',
}
export const imports = [...Object.keys(packages).filter((name) => name !== '@tiptap/pm'), '@tiptap/pm/state']

let core: any
let StarterKit: any
let extensions: any
let state: any
let BubbleMenu: any
let FloatingMenu: any
let Image: any
let Mention: any
let Suggestion: any

export const load = async (importPackage: (name: string) => Promise<any>) => {
  core = await importPackage('@tiptap/core')
  state = await importPackage('@tiptap/pm/state')
  extensions = await importPackage('@tiptap/extensions')
  StarterKit = (await importPackage('@tiptap/starter-kit')).default
  BubbleMenu = (await importPackage('@tiptap/extension-bubble-menu')).default
  FloatingMenu = (await importPackage('@tiptap/extension-floating-menu')).default
  Image = (await importPackage('@tiptap/extension-image')).default
  Mention = (await importPackage('@tiptap/extension-mention')).default
  Suggestion = (await importPackage('@tiptap/suggestion')).default
}

const content = '<h1>Title</h1><p>Some <strong>text</strong> with a <a href="#">link</a></p><ul><li><p>Item</p></li></ul><p></p>'

const create = (extra: unknown[] = [], options: object = {}) =>
  // New functions per editor make retained editors visible in the measurement.
  new core.Editor({ element: element(), extensions: [StarterKit, ...extra], content, onUpdate: () => {}, onDestroy: () => {}, ...options })

const destroy = (editor: any) => {
  const { element } = editor.options
  editor.destroy()
  element?.remove?.()
}

const menu = () => {
  const node = document.createElement('div')
  node.className = 'e2e-menu'
  node.textContent = 'Menu'
  node.onclick = () => {}
  return node
}

const suggestionPopup = (items: (query: { signal?: AbortSignal }) => unknown = () => ['a', 'b']) => ({
  items,
  render: () => {
    let popup: HTMLElement
    return {
      onStart: () => {
        popup = element()
        popup.className = 'e2e-suggestion'
        popup.onclick = () => {}
      },
      onUpdate: () => {},
      onKeyDown: () => false,
      onExit: () => popup?.remove(),
    }
  },
})

const customNode = () =>
  core.Node.create({
    name: 'custom',
    group: 'block',
    content: 'inline*',
    addStorage: () => ({ read: () => {} }),
    parseHTML: () => [{ tag: 'custom-node' }],
    renderHTML: ({ HTMLAttributes }: any) => ['custom-node', HTMLAttributes, 0],
    addNodeView: () => () => {
      const dom = document.createElement('section')
      dom.onclick = () => {}
      return { dom, contentDOM: dom.appendChild(document.createElement('div')), destroy: () => {} }
    },
    addCommands: () => ({
      insertCustom:
        () =>
        ({ commands }: any) =>
          commands.insertContent({ type: 'custom' }),
    }),
    addKeyboardShortcuts: () => ({ 'Mod-e': () => true }),
    addInputRules: () => [core.textInputRule({ find: /\(c\)$/, replace: 'x' })],
    addPasteRules: () => [core.textPasteRule({ find: /\(c\)/g, replace: 'x' })],
    onTransaction: () => {},
  })

interface Feature {
  extensions?(): unknown[]
  options?(): object
  use?(editor: any): unknown
}

const features: Record<string, Feature> = {
  default: {},
  'destroy-after-create-event': { use: (editor) => until(() => editor.isInitialized) },
  commands: {
    use: (editor) => {
      editor.chain().selectAll().toggleBold().toggleItalic().setTextSelection(3).insertContent('<p>x</p>').run()
      editor.can().chain().toggleBold().run()
      editor.commands.undo?.()
      editor.commands.redo?.()
      editor.commands.setContent(content)
      editor.commands.clearContent()
    },
  },
  focus: {
    use: async (editor) => {
      editor.commands.focus('end')
      await frame()
      await frame()
      editor.commands.blur()
      await frame()
    },
  },
  'focus-pending': { use: (editor) => editor.commands.focus('end') },
  autofocus: { options: () => ({ autofocus: true }), use: frame },
  'keyboard-shortcuts': {
    use: (editor) => {
      editor.commands.keyboardShortcut('Mod-b')
      press(editor.view.dom, 'b', { ctrlKey: true })
    },
  },
  'input-rules': {
    use: async (editor) => {
      editor.commands.setContent('<p></p>')
      editor.commands.insertContent('# ', { applyInputRules: true })
      await task()
    },
  },
  'inject-html': { use: (editor) => editor.getHTML() && editor.getJSON() && editor.getText() },
  'content-error': {
    options: () => ({ enableContentCheck: true, content: '<unknown-tag>x</unknown-tag>', onContentError: () => {} }),
  },
  'event-listeners': {
    use: (editor) => {
      const listener = () => {}
      editor.on('transaction', listener)
      editor.once('update', () => {})
      editor.commands.insertContent('x')
      editor.off('transaction', listener)
    },
  },
  'bubble-menu': {
    extensions: () => [BubbleMenu.configure({ element: menu(), updateDelay: 0, shouldShow: () => true })],
    use: async (editor) => {
      editor.commands.focus()
      editor.commands.setTextSelection({ from: 2, to: 5 })
      await until(() => find('.e2e-menu'))
      await frame()
    },
  },
  'bubble-menu-pending-update': {
    extensions: () => [BubbleMenu.configure({ element: menu(), updateDelay: 100_000, resizeDelay: 100_000 })],
    use: (editor) => {
      editor.commands.setTextSelection({ from: 2, to: 5 })
      window.dispatchEvent(new Event('resize'))
    },
  },
  'floating-menu': {
    extensions: () => [FloatingMenu.configure({ element: menu(), updateDelay: 0, shouldShow: () => true })],
    use: async (editor) => {
      editor.commands.focus('end')
      await until(() => find('.e2e-menu'))
      await frame()
    },
  },
  mention: {
    extensions: () => [Mention.configure({ suggestion: suggestionPopup() })],
    use: async (editor) => {
      editor.commands.focus('end')
      editor.commands.insertContent('@a')
      await until(() => find('.e2e-suggestion'))
    },
  },
  'mention-closed-by-escape': {
    extensions: () => [Mention.configure({ suggestion: suggestionPopup() })],
    use: async (editor) => {
      editor.commands.focus('end')
      editor.commands.insertContent('@a')
      await until(() => find('.e2e-suggestion'))
      press(editor.view.dom, 'Escape')
      await until(() => !find('.e2e-suggestion'))
    },
  },
  'mention-items-pending': {
    extensions: () => [Mention.configure({ suggestion: suggestionPopup(() => new Promise(() => {})) })],
    use: async (editor) => {
      editor.commands.focus('end')
      editor.commands.insertContent('@a')
      await task()
    },
  },
  image: {
    extensions: () => [Image.configure({ resize: { enabled: true, alwaysPreserveAspectRatio: true } })],
    use: async (editor) => {
      editor.commands.setImage({ src: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' })
      await task()
    },
  },
  'image-resize-pending': {
    extensions: () => [Image.configure({ resize: { enabled: true } })],
    use: async (editor) => {
      editor.commands.setImage({ src: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' })
      const handle = await until(() => editor.view.dom.querySelector('[data-resize-handle]'))
      handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 5, clientY: 5 }))
      document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 50, clientY: 50 }))
      await task()
    },
  },
  'custom-node': {
    extensions: () => [customNode()],
    use: (editor) => {
      editor.commands.insertCustom()
      editor.commands.setContent(content)
    },
  },
  'placeholder-and-character-count': {
    extensions: () => [
      extensions.Placeholder.configure({ placeholder: () => 'Type' }),
      extensions.CharacterCount,
      extensions.Focus,
      extensions.Selection,
    ],
    use: frame,
  },
  'node-selection': {
    use: (editor) => {
      editor.commands.focus()
      editor.commands.setNodeSelection(0)
    },
  },
  'text-direction': { options: () => ({ textDirection: 'rtl' }) },
  'node-position': {
    use: (editor) => {
      editor.$pos(1)
      editor.$nodes('paragraph')
      editor.$doc.querySelector('heading')
    },
  },
}

let shared: any
// No undo history, which would grow for hundreds of cycles.
const getShared = () => (shared ??= create([], { extensions: [StarterKit.configure({ undoRedo: false })] }))

export const scenarios: Record<string, Scenario> = {}
for (const [name, { extensions, options, use }] of Object.entries(features)) {
  scenarios[`destroy-${name}`] = {
    run: async () => {
      const editor = create(extensions?.(), options?.())
      await use?.(editor)
      destroy(editor)
      await task()
    },
  }
  if (extensions || options || name.endsWith('-pending')) continue
  scenarios[`long-lived-${name}`] = {
    run: async () => {
      const editor = getShared()
      await use?.(editor)
      editor.chain().setMeta('addToHistory', false).setContent(content).run()
      await task()
    },
  }
}

const plugin = () =>
  new state.Plugin({ key: new state.PluginKey('e2e'), view: () => ({ destroy: () => {} }), props: { handleClick: () => false } })

Object.assign(scenarios, {
  'long-lived-register-plugin': {
    run: () => {
      const editor = getShared()
      const own = plugin()
      editor.registerPlugin(own)
      editor.unregisterPlugin(own.spec.key)
    },
  },
  'long-lived-register-suggestion': {
    run: async () => {
      const editor = getShared()
      const pluginKey = new state.PluginKey('suggestion')
      editor.registerPlugin(Suggestion({ editor, pluginKey, char: '/', ...suggestionPopup() }))
      editor.commands.focus('end')
      editor.commands.insertContent('/a')
      await until(() => find('.e2e-suggestion'))
      editor.commands.setContent(content)
      await until(() => !find('.e2e-suggestion'))
      editor.unregisterPlugin(pluginKey)
    },
  },
  'long-lived-mount-unmount': {
    run: async () => {
      mounted ??= create([customNode(), Mention.configure({ suggestion: suggestionPopup() })], { element: null })
      const host = element()
      mounted.mount(host)
      mounted.commands.focus()
      await frame()
      mounted.unmount()
      host.remove()
    },
  },
  'long-lived-set-options': {
    run: () => {
      const editor = getShared()
      editor.setOptions({ editorProps: { attributes: { class: 'x' }, handleClick: () => false } })
      editor.setEditable(false)
      editor.setEditable(true)
    },
  },
  'destroy-dom-removed-first': {
    run: async () => {
      const editor = create()
      editor.commands.focus()
      await frame()
      editor.options.element.remove()
      await frame()
      editor.destroy()
    },
  },
  'destroy-before-mount': { run: () => create([], { element: null }).destroy() },
  'static-html-helpers': {
    run: () => {
      const json = core.generateJSON?.(content, [StarterKit])
      if (json) core.generateHTML(json, [StarterKit])
      core.getSchema([StarterKit, customNode()])
    },
  },
  'shared-extension-instance': {
    run: () => {
      sharedExtension ??= customNode()
      destroy(create([sharedExtension]))
    },
  },
  'shared-configured-extension': {
    run: () => {
      configured ??= [StarterKit.configure({ heading: { levels: [1] } }), Mention.configure({ suggestion: suggestionPopup() })]
      destroy(create([], { extensions: configured }))
    },
  },
  'extend-and-configure': {
    run: () =>
      destroy(
        create([
          Mention.extend({ name: 'other', addOptions: () => ({ ...Mention.options, read: () => {} }) }).configure({
            suggestion: suggestionPopup(),
          }),
        ]),
      ),
  },
} satisfies Record<string, Scenario>)
let mounted: any
let sharedExtension: any
let configured: any
