import type { Scenario } from '../../src/types.ts'
import { element, frame, mouse, press, task } from './shared/ui.ts'

export const packages = {
  'prosemirror-view': '1.45.0',
  'prosemirror-state': '1.4.4',
  'prosemirror-model': '1.26.0',
  'prosemirror-history': '1.5.3',
  'prosemirror-keymap': '1.2.3',
  'prosemirror-commands': '1.7.3',
  'prosemirror-collab': '1.3.1',
  'prosemirror-tables': '1.8.5',
  'prosemirror-inputrules': '1.7.0',
  'prosemirror-dropcursor': '1.8.4',
  'prosemirror-gapcursor': '1.4.1',
  'prosemirror-schema-basic': '1.2.5',
  'prosemirror-schema-list': '1.6.1',
}
const pm: Record<string, any> = {}
let schema: any

export const load = async (importPackage: (name: string) => Promise<any>) => {
  for (const name of Object.keys(packages)) pm[name.slice('prosemirror-'.length)] = await importPackage(name)
  schema = createSchema()
}

const createSchema = () => {
  const basic = pm['schema-basic'].schema.spec
  const tables = pm.tables.tableNodes({ tableGroup: 'block', cellContent: 'block+', cellAttributes: {} })
  return new pm.model.Schema({
    nodes: pm['schema-list'].addListNodes(basic.nodes.append(tables), 'paragraph block*', 'block'),
    marks: basic.marks,
  })
}

const content = `<h1>Title</h1><p>Some <strong>text</strong> to edit</p><ul><li><p>Item</p></li></ul>
<table><tr><td><p>1</p></td><td><p>2</p></td></tr><tr><td><p>3</p></td><td><p>4</p></td></tr></table><p>End</p>`

const parse = (html: string, from = schema) => {
  const container = document.createElement('div')
  container.innerHTML = html
  return pm.model.DOMParser.fromSchema(from).parse(container)
}

const basePlugins = () => [
  pm.history.history(),
  pm.keymap.keymap({ 'Mod-z': pm.history.undo, Enter: () => false }),
  pm.keymap.keymap(pm.commands.baseKeymap),
  pm.inputrules.inputRules({ rules: [...pm.inputrules.smartQuotes, pm.inputrules.wrappingInputRule(/^>\s$/, schema.nodes.blockquote)] }),
  pm.dropcursor.dropCursor(),
  pm.gapcursor.gapCursor(),
]

const createState = (plugins: unknown[] = [], doc = parse(content)) =>
  pm.state.EditorState.create({ doc, plugins: [...basePlugins(), ...plugins] })

const create = (plugins: unknown[] = [], props: object = {}) => {
  const place = element()
  // A new function per editor makes retained editors visible in the measurement.
  return new pm.view.EditorView(place, { state: createState(plugins), handleClick: () => false, ...props })
}

const destroy = (view: any) => {
  const place = view.dom.parentElement
  view.destroy()
  place?.remove()
}

const select = (view: any, from: number, to = from) =>
  view.dispatch(view.state.tr.setSelection(pm.state.TextSelection.create(view.state.doc, from, to)))

const viewPlugin = () =>
  new pm.state.Plugin({
    key: new pm.state.PluginKey('view'),
    state: { init: () => ({ read: () => {} }), apply: (_: unknown, value: unknown) => value },
    view: (view: any) => {
      const tooltip = document.body.appendChild(document.createElement('div'))
      tooltip.onclick = () => view.focus()
      return { update: () => {}, destroy: () => tooltip.remove() }
    },
    props: { handleDOMEvents: { mousemove: () => false, scroll: () => false }, attributes: { class: 'x' } },
  })

const decorationPlugin = () =>
  new pm.state.Plugin({
    props: {
      decorations: (state: any) =>
        pm.view.DecorationSet.create(state.doc, [
          pm.view.Decoration.inline(3, 5, { class: 'x' }),
          pm.view.Decoration.node(0, state.doc.firstChild.nodeSize, { class: 'y' }),
          pm.view.Decoration.widget(
            1,
            () => {
              const node = document.createElement('i')
              node.onclick = () => {}
              return node
            },
            { key: 'widget', destroy: () => {} },
          ),
        ]),
    },
  })

const nodeViews = () => ({
  heading: (_node: unknown, view: any, getPos: () => number) => {
    const dom = document.createElement('section')
    dom.onclick = () => view.nodeDOM(getPos())
    return {
      dom,
      contentDOM: dom.appendChild(document.createElement('h1')),
      update: (node: any) => node.type.name === 'heading',
      selectNode: () => {},
      deselectNode: () => {},
      stopEvent: () => false,
      ignoreMutation: () => false,
      destroy: () => {},
    }
  },
})

interface Feature {
  plugins?(): unknown[]
  props?(): object
  use?(view: any): unknown
}

const features: Record<string, Feature> = {
  default: {},
  'typing-dom': {
    use: async (view) => {
      select(view, 10)
      view.focus()
      document.execCommand('insertText', false, 'x')
      await frame()
      view.domObserver.flush()
    },
  },
  history: {
    use: (view) => {
      for (const text of ['a', 'b']) view.dispatch(view.state.tr.insertText(text, 10))
      pm.history.undo(view.state, view.dispatch)
      pm.history.redo(view.state, view.dispatch)
      pm.history.undo(view.state, view.dispatch)
    },
  },
  commands: {
    use: (view) => {
      select(view, 10, 13)
      pm.commands.toggleMark(schema.marks.em)(view.state, view.dispatch)
      pm.commands.wrapIn(schema.nodes.blockquote)(view.state, view.dispatch)
      pm.commands.lift(view.state, view.dispatch)
      pm.commands.toggleMark(schema.marks.em)(view.state, view.dispatch)
    },
  },
  'keymap-events': {
    use: async (view) => {
      select(view, 10)
      view.focus()
      press(view.dom, 'ArrowRight')
      press(view.dom, 'Enter', { keyCode: 13 } as KeyboardEventInit)
      press(view.dom, 'Shift', { keyCode: 16 } as KeyboardEventInit)
      await frame()
    },
  },
  'input-rules': {
    use: (view) => {
      select(view, 8)
      view.someProp('handleTextInput', (handle: any) => handle(view, 8, 8, '"', () => view.state.tr))
      pm.inputrules.undoInputRule(view.state, view.dispatch)
    },
  },
  'plugin-view': { plugins: () => [viewPlugin()] },
  decorations: { plugins: () => [decorationPlugin()], use: (view) => view.dispatch(view.state.tr.insertText('x', 10)) },
  'node-views': {
    props: () => ({ nodeViews: nodeViews() }),
    use: (view) => {
      view.dispatch(view.state.tr.delete(0, view.state.doc.firstChild.nodeSize))
    },
  },
  'mark-views': {
    props: () => ({
      markViews: {
        strong: () => {
          const dom = document.createElement('b')
          dom.onclick = () => {}
          return { dom, contentDOM: dom, destroy: () => {} }
        },
      },
    }),
  },
  'gap-cursor': {
    use: async (view) => {
      const position = view.state.doc.content.size
      const $pos = view.state.doc.resolve(position)
      if (pm.gapcursor.GapCursor.findFrom($pos, -1)) view.dispatch(view.state.tr.setSelection(pm.state.Selection.atEnd(view.state.doc)))
      view.focus()
      await frame()
    },
  },
  tables: {
    plugins: () => [pm.tables.columnResizing({}), pm.tables.tableEditing()],
    use: (view) => {
      let cell = 0
      view.state.doc.descendants((node: any, position: number) => {
        if (node.type.name === 'table_cell' && !cell) cell = position + 2
      })
      select(view, cell)
      for (const command of ['addColumnAfter', 'addRowAfter', 'deleteColumn', 'deleteRow', 'toggleHeaderRow'])
        pm.tables[command](view.state, view.dispatch)
    },
  },
  'cell-selection': {
    plugins: () => [pm.tables.tableEditing()],
    use: (view) => {
      let cell = 0
      view.state.doc.descendants((node: any, position: number) => {
        if (node.type.name === 'table_cell' && !cell) cell = position
      })
      view.focus()
      view.dispatch(view.state.tr.setSelection(pm.tables.CellSelection.create(view.state.doc, cell)))
    },
  },
  'node-selection': {
    use: (view) => {
      view.focus()
      view.dispatch(view.state.tr.setSelection(pm.state.NodeSelection.create(view.state.doc, 0)))
    },
  },
  'node-selection-replaced-by-text-selection': {
    use: (view) => {
      view.focus()
      view.dispatch(view.state.tr.setSelection(pm.state.NodeSelection.create(view.state.doc, 0)))
      select(view, 10)
    },
  },
  'tables-resize': {
    plugins: () => [pm.tables.columnResizing({}), pm.tables.tableEditing()],
    use: async (view) => {
      const cell = view.dom.querySelector('td')
      const { bottom, right } = cell.getBoundingClientRect()
      const at = { clientX: right - 1, clientY: bottom - 5, buttons: 1, button: 0 }
      mouse(cell, 'mousemove', at)
      if (pm.tables.columnResizingPluginKey.getState(view.state).activeHandle < 0) throw new Error('No column to resize')
      mouse(cell, 'mousedown', at)
      mouse(window, 'mousemove', { ...at, clientX: at.clientX + 20 })
      await task()
      mouse(window, 'mouseup', { clientX: 200 })
    },
  },
  'tables-cell-selection-by-mouse': {
    plugins: () => [pm.tables.tableEditing()],
    use: async (view) => {
      const cells = view.dom.querySelectorAll('td')
      const at = (cell: Element) => {
        const { left, top } = cell.getBoundingClientRect()
        return { clientX: left + 5, clientY: top + 5, buttons: 1, button: 0 }
      }
      mouse(cells[0], 'mousedown', at(cells[0]))
      mouse(cells[3], 'mousemove', at(cells[3]))
      await task()
      mouse(cells[3], 'mouseup', at(cells[3]))
    },
  },
  'mouse-down-pending': {
    use: async (view) => {
      const target = view.dom.querySelector('p')
      const { left, top } = target.getBoundingClientRect()
      mouse(target, 'mousedown', { clientX: left + 5, clientY: top + 5, button: 0, buttons: 1, detail: 1 })
      await task()
    },
  },
  drag: {
    use: async (view) => {
      const target = view.dom.querySelector('p')
      select(view, 9, 12)
      const { left, top } = target.getBoundingClientRect()
      const at = { bubbles: true, cancelable: true, clientX: left + 5, clientY: top + 5, dataTransfer: new DataTransfer() }
      target.dispatchEvent(new DragEvent('dragstart', at))
      target.dispatchEvent(new DragEvent('dragover', at))
      await task()
      // Without this, the drop cursor waits five seconds for the next event.
      target.dispatchEvent(new DragEvent('dragend', at))
    },
  },
  'composition-pending': {
    use: async (view) => {
      view.focus()
      view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      view.dom.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: 'x' }))
      await task()
    },
  },
  'clipboard-paste': {
    use: (view) => {
      select(view, 10, 12)
      const { dom } = view.serializeForClipboard(view.state.selection.content())
      view.pasteHTML(dom.innerHTML)
      view.pasteText('text')
    },
  },
  'focus-blur': {
    use: async (view) => {
      view.focus()
      await frame()
      view.dom.blur()
      await task()
    },
  },
  'read-only': { props: () => ({ editable: () => false }) },
}

let shared: any
const getShared = () => (shared ??= create())

export const scenarios: Record<string, Scenario> = {}
for (const [name, { plugins, props, use }] of Object.entries(features)) {
  scenarios[`destroy-${name}`] = {
    run: async () => {
      const view = create(plugins?.(), props?.())
      await use?.(view)
      destroy(view)
      await task()
    },
  }
  if (name.endsWith('-pending')) continue
  scenarios[`long-lived-${name}`] = {
    run: async () => {
      const view = getShared()
      view.dom.parentElement.style.display = ''
      view.setProps({ nodeViews: undefined, markViews: undefined, editable: undefined, ...props?.(), state: createState(plugins?.()) })
      await use?.(view)
      view.setProps({ nodeViews: undefined, markViews: undefined, editable: undefined, state: createState() })
      await frame()
      view.dom.parentElement.style.display = 'none'
    },
  }
}

Object.assign(scenarios, {
  'long-lived-reconfigure-plugins': {
    run: () => {
      const view = getShared()
      const { plugins } = view.state
      view.updateState(view.state.reconfigure({ plugins: [...plugins, viewPlugin(), decorationPlugin()] }))
      view.updateState(view.state.reconfigure({ plugins }))
    },
  },
  'long-lived-direct-plugins': {
    run: () => {
      const view = getShared()
      view.setProps({ plugins: [new pm.state.Plugin({ view: () => ({ destroy: () => {} }), props: { handleClick: () => false } })] })
      view.setProps({ plugins: [] })
    },
  },
  'destroy-mounted-on-element': {
    run: async () => {
      const mount = element()
      const view = new pm.view.EditorView({ mount }, { state: createState([viewPlugin()]) })
      view.focus()
      await frame()
      view.destroy()
      mount.remove()
    },
  },
  'destroy-never-attached': { run: () => new pm.view.EditorView(null, { state: createState([decorationPlugin()]) }).destroy() },
  'destroy-dom-removed-first': {
    run: async () => {
      const view = create([viewPlugin()])
      view.focus()
      await frame()
      view.dom.parentElement.remove()
      await frame()
      view.destroy()
    },
  },
  'destroy-in-shadow-root': {
    run: async () => {
      const host = element()
      const place = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'))
      const view = new pm.view.EditorView(place, { state: createState(), handleClick: () => false })
      view.focus()
      await frame()
      view.destroy()
      host.remove()
    },
  },
  'schema-per-cycle': {
    run: () => {
      const own = createSchema()
      const place = element()
      const doc = parse('<p>Text</p>', own)
      const view = new pm.view.EditorView(place, { state: pm.state.EditorState.create({ doc }), handleClick: () => false })
      pm.model.DOMSerializer.fromSchema(own).serializeFragment(doc.content)
      view.destroy()
      place.remove()
    },
  },
  'collab-peers': {
    run: () => {
      const steps: any[] = []
      const peers = ['a', 'b'].map((clientID) => create([pm.collab.collab({ clientID, version: 0 })]))
      for (const peer of peers) peer.dispatch(peer.state.tr.insertText('x', 10))
      const receive = (peer: any) => {
        const missing = steps.slice(pm.collab.getVersion(peer.state))
        peer.dispatch(
          pm.collab.receiveTransaction(
            peer.state,
            missing.map(({ step }) => step),
            missing.map(({ clientID }) => clientID),
          ),
        )
      }
      for (const peer of [...peers, ...peers]) {
        receive(peer)
        const sendable = pm.collab.sendableSteps(peer.state)
        if (sendable) steps.push(...sendable.steps.map((step: unknown) => ({ step, clientID: sendable.clientID })))
        receive(peer)
      }
      if (!peers[0].state.doc.eq(peers[1].state.doc)) throw new Error('The peers are out of sync')
      for (const peer of peers) destroy(peer)
    },
  },
  'state-json': {
    run: () => {
      const plugin = viewPlugin()
      const state = createState([plugin])
      pm.state.EditorState.fromJSON({ schema, plugins: state.plugins }, state.toJSON())
    },
  },
} satisfies Record<string, Scenario>)
