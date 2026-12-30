import type { Scenario } from '../../src/types.ts'
import { createReactRoots, find, frame, type Mounted, task, until } from './shared/ui.ts'

export const packages = {
  '@tiptap/core': '3.35.3',
  '@tiptap/pm': '3.35.3',
  '@tiptap/react': '3.35.3',
  '@tiptap/starter-kit': '3.35.3',
  react: '19.3.1',
  'react-dom': '19.3.1',
}
export const imports = [
  '@tiptap/core',
  '@tiptap/react',
  '@tiptap/react/menus',
  '@tiptap/starter-kit',
  'react',
  'react-dom',
  'react-dom/client',
]

let core: any
let h: any
let menus: any
let react: any
let roots: ReturnType<typeof createReactRoots>
let StarterKit: any
let tiptap: any

export const load = async (importPackage: (name: string) => Promise<any>) => {
  core = await importPackage('@tiptap/core')
  tiptap = await importPackage('@tiptap/react')
  menus = await importPackage('@tiptap/react/menus')
  StarterKit = (await importPackage('@tiptap/starter-kit')).default
  react = await importPackage('react')
  h = react.createElement
  const { flushSync } = await importPackage('react-dom')
  roots = createReactRoots((await importPackage('react-dom/client')).createRoot, flushSync)
}

const NodeView = ({ editor, getPos, selected }: any) => {
  react.useEffect(() => () => {}, [])
  return h(
    tiptap.NodeViewWrapper,
    { 'data-node-view': '', onClick: () => editor.commands.setNodeSelection(getPos()) },
    String(selected),
    h(tiptap.NodeViewContent),
  )
}
const MarkView = () => h('b', { 'data-mark-view': '', onClick: () => {} }, h(tiptap.MarkViewContent))

const createNode = () =>
  core.Node.create({
    name: 'custom',
    group: 'block',
    content: 'inline*',
    parseHTML: () => [{ tag: 'custom-node' }],
    renderHTML: () => ['custom-node', 0],
    addNodeView: () => tiptap.ReactNodeViewRenderer(NodeView, { trackNodeViewPosition: true }),
  })
const createMark = () =>
  core.Mark.create({
    name: 'customMark',
    parseHTML: () => [{ tag: 'custom-mark' }],
    renderHTML: () => ['custom-mark', 0],
    addMarkView: () => tiptap.ReactMarkViewRenderer(MarkView),
  })

const content = '<p>Some text</p>'
const customContent = '<custom-node>One</custom-node><custom-node>Two</custom-node><p><custom-mark>mark</custom-mark></p>'
const custom = () => ({ extensions: [StarterKit, createNode(), createMark()], content: customContent })

let latest: any
interface Props {
  readonly options?: object
  readonly deps?: readonly unknown[]
  readonly children?: (editor: any) => unknown
}
const Editor = ({ children, deps, options }: Props) => {
  const editor = tiptap.useEditor({ extensions: [StarterKit], content, onUpdate: () => {}, ...options }, deps)
  latest = editor
  return h('div', { onClick: () => {} }, h(tiptap.EditorContent, { editor, 'data-editor': '' }), editor && children?.(editor))
}
const State = ({ editor }: any) => {
  const { bold } = tiptap.useEditorState({ editor, selector: ({ editor }: any) => ({ bold: editor.isActive('bold') }) })
  return h('i', { 'data-bold': String(bold) })
}

const ready = () => until(() => find('.ProseMirror') && latest)

const cases: Record<string, (mounted: Mounted) => Promise<unknown>> = {
  default: async ({ render }) => {
    render(h(Editor))
    await ready()
  },
  'unmount-at-once': async ({ render }) => render(h(Editor)),
  'not-immediately-rendered': async ({ render }) => {
    render(h(Editor, { options: { immediatelyRender: false } }))
    await ready()
  },
  'rerender-with-new-options': async ({ render }) => {
    for (const color of ['a', 'b', 'c']) {
      render(h(Editor, { options: { editorProps: { attributes: { class: color } } } }))
      await ready()
      await task()
    }
  },
  'recreated-by-dependencies': async ({ render }) => {
    for (const id of [1, 2, 3]) {
      render(h(Editor, { deps: [id] }))
      await ready()
      await task()
    }
  },
  'rerender-on-transaction': async ({ render }) => {
    render(h(Editor, { options: { shouldRerenderOnTransaction: true } }))
    const editor = await ready()
    editor.commands.insertContent('x')
    await frame()
  },
  'editor-state': async ({ render }) => {
    render(h(Editor, { children: (editor) => h(State, { editor }) } satisfies Props))
    const editor = await ready()
    editor.chain().selectAll().toggleBold().run()
    await until(() => find('[data-bold=true]'))
  },
  'node-views': async ({ render }) => {
    render(h(Editor, { options: custom() }))
    await ready()
    await until(() => document.querySelectorAll('[data-node-view]').length === 2)
  },
  'node-views-removed': async ({ render }) => {
    render(h(Editor, { options: custom() }))
    const editor = await ready()
    await until(() => find('[data-node-view]'))
    editor.commands.setNodeSelection(0)
    editor.commands.setContent(content)
    await until(() => !find('[data-node-view]'))
  },
  'bubble-and-floating-menu': async ({ render }) => {
    render(
      h(Editor, {
        children: (editor) => [
          h(
            menus.BubbleMenu,
            { key: 1, editor, updateDelay: 0, shouldShow: () => true },
            h('button', { 'data-bubble': '', onClick: () => {} }),
          ),
          h(menus.FloatingMenu, { key: 2, editor, updateDelay: 0, shouldShow: () => true }, h('button', { onClick: () => {} })),
        ],
      } satisfies Props),
    )
    const editor = await ready()
    editor.commands.focus()
    editor.commands.setTextSelection({ from: 1, to: 4 })
    await until(() => find('[data-bubble]'))
    await frame()
  },
  provider: async ({ render }) => {
    const Child = () => {
      const { editor } = tiptap.useCurrentEditor()
      return editor && h(State, { editor })
    }
    render(h(tiptap.EditorProvider, { extensions: [StarterKit], content, onCreate: () => {} }, h(Child)))
    await until(() => find('[data-bold]'))
  },
  'hidden-activity': async ({ render }) => {
    const view = (mode: string) => h(react.Activity, { mode }, h(Editor, { options: custom() }))
    render(view('visible'))
    await ready()
    render(view('hidden'))
    await frame()
    await task()
  },
}

const cycle = async (run: (mounted: Mounted) => Promise<unknown>, mounted: Mounted) => {
  await run(mounted)
  const editor = latest
  mounted.unmount()
  latest = undefined
  // The hook destroys the editor shortly after unmounting.
  if (editor) await until(() => editor.isDestroyed)
  await frame()
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, run] of Object.entries(cases)) {
  scenarios[name] = { run: () => cycle(run, roots.sharedRoot()) }
  scenarios[`${name}-own-root`] = { run: () => cycle(run, roots.ownRoot()) }
}

let editor: any
const View = ({ show }: { show: string }) => {
  const props = { editor, 'data-editor': '' }
  return h('div', { onClick: () => {} }, show === 'content' ? h(tiptap.EditorContent, props) : h('i'))
}
const getEditor = () =>
  (editor ??= new tiptap.Editor({
    ...custom(),
    extensions: [StarterKit.configure({ undoRedo: false }), createNode(), createMark()],
  }))

const setContent = (html: string) => editor.chain().setMeta('addToHistory', false).setContent(html).run()

const longLived: Record<string, (mounted: Mounted) => Promise<unknown>> = {
  'content-remounted': async ({ render }) => {
    getEditor()
    render(h(View, { show: 'content' }))
    await until(() => find('[data-node-view]'))
    render(h(View, { show: 'nothing' }))
    await frame()
  },
  'menus-remounted': async ({ render }) => {
    getEditor()
    render(
      h(
        'div',
        null,
        h(tiptap.EditorContent, { editor }),
        h(menus.BubbleMenu, { editor, updateDelay: 0, shouldShow: () => true }, h('button', { 'data-bubble': '', onClick: () => {} })),
      ),
    )
    editor.commands.focus()
    editor.commands.setTextSelection({ from: 1, to: 3 })
    await until(() => find('[data-bubble]'))
    await frame()
  },
  'node-view-added-and-removed': async ({ render }) => {
    getEditor()
    render(h(View, { show: 'content' }))
    setContent(customContent)
    await until(() => find('[data-node-view]'))
    setContent(content)
    await until(() => !find('[data-node-view]'))
    setContent(customContent)
    await until(() => find('[data-node-view]'))
  },
  'editor-state-subscribed': async ({ render }) => {
    getEditor()
    render(h(State, { editor }))
    await frame()
  },
  renderer: async () => {
    getEditor()
    const renderer = new tiptap.ReactRenderer(MarkView, { editor, props: { read: () => {} } })
    renderer.updateProps({ read: () => {} })
    await task()
    renderer.destroy()
    await task()
  },
}
for (const [name, run] of Object.entries(longLived)) {
  scenarios[`long-lived-editor-${name}`] = {
    run: async () => {
      const mounted = roots.sharedRoot()
      await run(mounted)
      mounted.unmount()
      await frame()
    },
  }
}
