import type { Scenario } from '../../src/types.ts'
import { element, find, frame, mouse, press, task, until } from './shared/ui.ts'

export const packages = {
  '@codemirror/state': '6.7.6',
  '@codemirror/view': '6.44.4',
  '@codemirror/language': '6.13.1',
  '@codemirror/autocomplete': '6.20.4',
  '@codemirror/search': '6.7.3',
  '@codemirror/lint': '6.9.8',
  '@codemirror/collab': '6.1.1',
  '@codemirror/commands': '6.11.2',
  '@codemirror/lang-javascript': '6.2.5',
}
let autocomplete: any
let collab: any
let commands: any
let javascript: any
let language: any
let lint: any
let search: any
let state: any
let v: any
let theme: unknown

export const load = async (importPackage: (name: string) => Promise<any>) => {
  autocomplete = await importPackage('@codemirror/autocomplete')
  collab = await importPackage('@codemirror/collab')
  commands = await importPackage('@codemirror/commands')
  javascript = await importPackage('@codemirror/lang-javascript')
  language = await importPackage('@codemirror/language')
  lint = await importPackage('@codemirror/lint')
  search = await importPackage('@codemirror/search')
  state = await importPackage('@codemirror/state')
  v = await importPackage('@codemirror/view')
  // Themes stay in the document, so they have to be created once.
  theme = v.EditorView.theme({ '&': { height: '200px' } }, {})
}

const doc = Array.from({ length: 200 }, (_, line) => `const value${line} = { a: [1, 2, ${line}] }`).join('\n')

const setup = (history: object = {}) => [
  v.lineNumbers(),
  v.highlightActiveLineGutter(),
  v.highlightSpecialChars(),
  commands.history(history),
  language.foldGutter(),
  v.drawSelection(),
  v.dropCursor(),
  state.EditorState.allowMultipleSelections.of(true),
  language.indentOnInput(),
  language.syntaxHighlighting(language.defaultHighlightStyle, { fallback: true }),
  language.bracketMatching(),
  autocomplete.closeBrackets(),
  autocomplete.autocompletion(),
  v.rectangularSelection(),
  v.crosshairCursor(),
  v.highlightActiveLine(),
  search.highlightSelectionMatches(),
  v.keymap.of([
    ...commands.defaultKeymap,
    ...search.searchKeymap,
    ...commands.historyKeymap,
    ...autocomplete.completionKeymap,
    ...lint.lintKeymap,
  ]),
  // A new function per editor makes retained editors visible in the measurement.
  v.EditorView.updateListener.of(() => {}),
]

const create = (extensions: unknown = [], options: object = {}, history?: object) => {
  const parent = element('div', 'height:200px;width:400px')
  const view = new v.EditorView({ doc, extensions: [setup(history), theme, extensions], parent, ...options })
  return view
}

const destroy = (view: any) => {
  const parent = view.dom.parentElement
  view.destroy()
  parent?.remove()
}

const type = (view: any, text: string) => {
  const { from, to } = view.state.selection.main
  view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.type' })
}

const completions = () =>
  autocomplete.autocompletion({
    override: [
      (context: any) => ({
        from: context.pos,
        options: [
          { label: 'alpha', info: () => document.createElement('div') },
          autocomplete.snippetCompletion('for (${a}) {\n\t${b}\n}', { label: 'loop' }),
        ],
      }),
    ],
  })

const slowCompletions = (aborted: () => void) =>
  autocomplete.autocompletion({
    override: [
      (context: any) => {
        context.addEventListener('abort', aborted)
        return new Promise(() => {})
      },
    ],
  })

const tooltipAt = (extra: object = {}) =>
  v.showTooltip.of({
    pos: 2,
    above: true,
    arrow: true,
    create: () => {
      const dom = document.createElement('div')
      dom.className = 'e2e-tooltip'
      dom.onclick = () => {}
      return { dom, mount: () => {}, destroy: () => {} }
    },
    ...extra,
  })

const hover = () =>
  v.hoverTooltip(
    (_: unknown, pos: number) => ({
      pos,
      create: () => ({ dom: Object.assign(document.createElement('div'), { className: 'e2e-hover' }) }),
    }),
    {
      hoverTime: 1,
    },
  )

const move = async (view: any) => {
  await frame()
  const rect = view.contentDOM.getBoundingClientRect()
  mouse(view.contentDOM.querySelector('.cm-line'), 'mousemove', { clientX: rect.left + 30, clientY: rect.top + 12 })
}

const panel = () =>
  v.showPanel.of(() => {
    const dom = document.createElement('div')
    dom.onclick = () => {}
    return { dom, mount: () => {}, destroy: () => {} }
  })

const widget = () => {
  class Widget extends v.WidgetType {
    read = () => {}
    toDOM() {
      return document.createElement('b')
    }
    destroy() {}
  }
  return v.EditorView.decorations.of(v.Decoration.set([v.Decoration.widget({ widget: new Widget(), side: 1 }).range(1)]))
}

const plugin = () => {
  const update = state.StateEffect.define()
  return [
    v.ViewPlugin.fromClass(
      class {
        listener = () => {}
        update() {}
        destroy() {}
      },
      { eventHandlers: { mousedown: () => {} }, eventObservers: { scroll: () => {} }, provide: () => [] },
    ),
    state.StateField.define({
      create: () => ({ read: () => {} }),
      update: (value: unknown, tr: any) => (tr.effects.some((e: any) => e.is(update)) ? {} : value),
    }),
  ]
}

const diagnostics = () => [
  { from: 0, to: 5, severity: 'error', message: 'Broken', actions: [{ name: 'Fix', apply: () => {} }] },
  { from: 10, to: 12, severity: 'warning', message: 'Odd', renderMessage: () => document.createElement('div') },
]

interface Feature {
  extension?(): unknown
  use?(view: any): unknown
  /** Leaves the editor as before, so it can be reused. */
  undo?(view: any): unknown
}

let aborts = 0
const features: Record<string, Feature> = {
  default: {},
  typing: {
    use: (view) => {
      type(view, 'a')
      type(view, 'b')
    },
    undo: (view) => {
      commands.undo(view)
    },
  },
  'typing-dom': {
    use: async (view) => {
      view.focus()
      document.execCommand('insertText', false, 'x')
      await until(() => view.state.doc.length > doc.length)
    },
    undo: (view) => {
      commands.undo(view)
    },
  },
  javascript: {
    extension: () => javascript.javascript({ typescript: true }),
    use: (view) => language.forceParsing(view, view.state.doc.length, 200),
  },
  'folding-all': {
    extension: () => javascript.javascript(),
    use: (view) => language.foldAll(view),
    undo: (view) => language.unfoldAll(view),
  },
  completion: {
    extension: completions,
    use: async (view) => {
      view.focus()
      autocomplete.startCompletion(view)
      await until(() => find('.cm-tooltip-autocomplete li'))
    },
    undo: async (view) => {
      autocomplete.closeCompletion(view)
      await until(() => !find('.cm-tooltip-autocomplete'))
    },
  },
  'completion-accept-snippet': {
    extension: completions,
    use: async (view) => {
      view.focus()
      autocomplete.startCompletion(view)
      await until(() => autocomplete.currentCompletions(view.state).length)
      view.dispatch({ effects: autocomplete.setSelectedCompletion(1) })
      // Completions can't be accepted right after opening.
      await until(() => autocomplete.acceptCompletion(view))
      autocomplete.nextSnippetField(view)
    },
    undo: (view) => {
      autocomplete.clearSnippet(view)
      commands.undo(view)
    },
  },
  'completion-pending': {
    extension: () => slowCompletions(() => aborts++),
    use: async (view) => {
      view.focus()
      autocomplete.startCompletion(view)
      await until(() => autocomplete.completionStatus(view.state) === 'pending')
      await task()
    },
    undo: (view) => autocomplete.closeCompletion(view),
  },
  'search-panel': {
    extension: () => search.search({ top: true }),
    use: (view) => {
      search.openSearchPanel(view)
      view.dispatch({ effects: search.setSearchQuery.of(new search.SearchQuery({ search: 'value1', replace: 'x' })) })
      search.findNext(view)
      search.selectMatches(view)
    },
    undo: (view) => search.closeSearchPanel(view),
  },
  'go-to-line-panel': {
    use: (view) => search.gotoLine(view),
    undo: (view) => press(find('.cm-dialog')!, 'Escape', { keyCode: 27 } as KeyboardEventInit),
  },
  'lint-diagnostics-panel': {
    extension: () => lint.lintGutter(),
    use: (view) => {
      view.dispatch(lint.setDiagnostics(view.state, diagnostics()))
      lint.openLintPanel(view)
      lint.nextDiagnostic(view)
    },
    undo: (view) => {
      lint.closeLintPanel(view)
      view.dispatch(lint.setDiagnostics(view.state, []))
    },
  },
  linter: {
    extension: () => lint.linter(() => diagnostics(), { delay: 1 }),
    use: async (view) => {
      lint.forceLinting(view)
      await until(() => lint.diagnosticCount(view.state))
    },
  },
  'linter-pending': {
    extension: () => lint.linter(() => new Promise(() => {}), { delay: 1 }),
    use: async (view) => {
      type(view, 'x')
      lint.forceLinting(view)
      await task()
    },
    undo: (view) => {
      commands.undo(view)
    },
  },
  tooltip: { extension: () => tooltipAt(), use: () => until(() => find('.e2e-tooltip')) },
  'tooltip-in-other-parent': {
    extension: () => [v.tooltips({ parent: document.body, position: 'absolute' }), tooltipAt()],
    use: () => until(() => find('.e2e-tooltip')),
  },
  'hover-tooltip': {
    extension: hover,
    use: async (view) => {
      await move(view)
      await until(() => find('.e2e-hover'))
    },
    undo: async (view) => {
      view.dispatch({ effects: v.closeHoverTooltips })
      await until(() => !find('.e2e-hover'))
    },
  },
  'hover-tooltip-pending': { extension: () => v.hoverTooltip(() => new Promise(() => {}), { hoverTime: 1 }), use: move },
  panel: { extension: panel },
  'widget-decoration': { extension: widget, use: frame },
  'view-plugin': { extension: plugin },
  gutter: {
    extension: () => {
      class Marker extends v.GutterMarker {
        read = () => {}
        toDOM = () => document.createElement('i')
        destroy() {}
      }
      const marker = new Marker()
      return v.gutter({ class: 'e2e-gutter', lineMarker: () => marker, domEventHandlers: { click: () => true } })
    },
    use: frame,
  },
  placeholder: { extension: () => v.placeholder(() => document.createElement('span')) },
  'match-decorator': {
    extension: () => {
      const decorator = new v.MatchDecorator({ regexp: /value\d/g, decoration: () => v.Decoration.mark({ class: 'x' }) })
      return v.ViewPlugin.define((view: any) => ({ decorations: decorator.createDeco(view), update: () => {} }), {
        decorations: (value: any) => value.decorations,
      })
    },
  },
  scroll: {
    use: async (view) => {
      view.dispatch({ effects: v.EditorView.scrollIntoView(view.state.doc.length) })
      await until(() => view.scrollDOM.scrollTop > 0)
      await frame()
    },
    undo: (view) => {
      view.scrollDOM.scrollTop = 0
    },
  },
  'measure-request-pending': {
    use: (view) => {
      view.requestMeasure({ read: () => 1, write: () => {} })
      view.dispatch({ effects: v.EditorView.scrollIntoView(100) })
    },
  },
  'mouse-selection-pending': {
    use: async (view) => {
      await frame()
      const rect = view.contentDOM.getBoundingClientRect()
      const at = { clientX: rect.left + 30, clientY: rect.top + 12, button: 0, detail: 1, buttons: 1 }
      mouse(view.contentDOM.querySelector('.cm-line'), 'mousedown', at)
      mouse(document, 'mousemove', { ...at, clientX: at.clientX + 40, clientY: rect.top + 5000 })
      await task()
    },
    undo: () => mouse(document, 'mouseup'),
  },
  'drag-and-drop-pending': {
    use: async (view) => {
      await frame()
      const rect = view.contentDOM.getBoundingClientRect()
      view.dispatch({ selection: { anchor: 0, head: 10 } })
      const data = new DataTransfer()
      const at = { bubbles: true, cancelable: true, clientX: rect.left + 5, clientY: rect.top + 12, dataTransfer: data }
      view.contentDOM.querySelector('.cm-line').dispatchEvent(new DragEvent('dragstart', at))
      view.contentDOM.dispatchEvent(new DragEvent('dragover', at))
      await frame()
    },
    undo: (view) => view.contentDOM.dispatchEvent(new DragEvent('dragend', { bubbles: true })),
  },
  'composition-pending': {
    use: async (view) => {
      view.focus()
      view.contentDOM.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      view.contentDOM.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: 'x' }))
      await task()
    },
    undo: (view) => view.contentDOM.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'x' })),
  },
  'focus-change': {
    use: async (view) => {
      view.focus()
      await until(() => view.hasFocus)
      view.contentDOM.blur()
      await task()
    },
  },
  'bidi-line-wrapping': { extension: () => [v.EditorView.lineWrapping, v.EditorView.perLineTextDirection.of(true)], use: frame },
  'dark-theme': { extension: () => v.EditorView.darkTheme.of(true) },
  'scroll-past-end': { extension: () => v.scrollPastEnd(), use: frame },
  announce: { use: (view) => view.dispatch({ effects: v.EditorView.announce.of('Text') }) },
}

let shared: any
let slot: any
const getShared = () => {
  if (shared) return shared
  slot = new state.Compartment()
  // A short undo history, which would grow for hundreds of cycles otherwise.
  shared = create(slot.of([]), {}, { minDepth: 1 })
  return shared
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, { extension, undo, use }] of Object.entries(features)) {
  scenarios[`destroy-${name}`] = {
    run: async () => {
      const view = create(extension?.())
      await use?.(view)
      destroy(view)
      await task()
    },
  }
  if (use && !undo && !extension) continue
  // One editor for the whole page, whose extensions are added and removed again.
  scenarios[`long-lived-reconfigure-${name}`] = {
    run: async () => {
      const view = getShared()
      view.dispatch({ effects: slot.reconfigure(extension?.() ?? []) })
      view.dispatch({ selection: { anchor: 0 } })
      await use?.(view)
      await undo?.(view)
      view.dispatch({ effects: slot.reconfigure([]) })
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc } })
      await frame()
    },
  }
}

Object.assign(scenarios, {
  'long-lived-set-state': {
    run: async () => {
      const view = getShared()
      const previous = view.state
      view.setState(state.EditorState.create({ doc: 'other', extensions: [setup(), tooltipAt(), panel(), plugin()] }))
      await frame()
      view.setState(previous)
      await frame()
    },
  },
  'destroy-without-parent': {
    run: async () => {
      const view = new v.EditorView({ doc, extensions: setup() })
      await frame()
      view.destroy()
    },
  },
  'destroy-dom-removed-first': {
    run: async () => {
      const view = create()
      await frame()
      view.dom.parentElement.remove()
      await frame()
      view.destroy()
    },
  },
  'destroy-in-shadow-root': {
    run: async () => {
      const host = element()
      const root = host.attachShadow({ mode: 'open' })
      const view = new v.EditorView({ doc, extensions: [setup(), theme], parent: root, root })
      view.focus()
      await frame()
      view.destroy()
      host.remove()
    },
  },
  'destroy-in-shadow-root-of-iframe': {
    run: async () => {
      const iframe = document.body.appendChild(document.createElement('iframe'))
      const owner = iframe.contentDocument!
      owner.onclick = () => {}
      const root = owner.body.appendChild(owner.createElement('div')).attachShadow({ mode: 'open' })
      const view = new v.EditorView({ doc, extensions: [setup(), theme], parent: root, root })
      await frame()
      view.destroy()
      iframe.remove()
    },
  },
  'destroy-moved-to-iframe': {
    run: async () => {
      const iframe = document.body.appendChild(document.createElement('iframe'))
      const view = create()
      const parent = view.dom.parentElement
      iframe.contentDocument!.body.append(view.dom)
      view.setRoot(iframe.contentDocument)
      await frame()
      view.destroy()
      parent.remove()
      iframe.remove()
    },
  },
  'theme-per-editor': {
    run: async () => {
      const view = create(v.EditorView.theme({ '.cm-content': { color: '#123456' } }))
      await frame()
      destroy(view)
    },
  },
  'two-editors-synchronized': {
    run: async () => {
      const views: any[] = []
      const sync = state.Annotation.define()
      const dispatch = (index: number) => (transaction: any) => {
        views[index].update([transaction])
        if (!transaction.changes.empty && !transaction.annotation(sync))
          views[1 - index].dispatch({ changes: transaction.changes, annotations: sync.of(true) })
      }
      views.push(create([], { dispatch: dispatch(0) }), create([], { dispatch: dispatch(1) }))
      type(views[0], 'x')
      type(views[1], 'y')
      for (const view of views) destroy(view)
    },
  },
  'collab-peers': {
    run: () => {
      const updates: any[] = []
      let authority = state.Text.of(['Start'])
      const peers = ['a', 'b'].map((clientID) => create(collab.collab({ startVersion: 0, clientID }), { doc: 'Start' }))
      for (const peer of peers) type(peer, 'x')
      for (const peer of [...peers, ...peers]) {
        peer.dispatch(collab.receiveUpdates(peer.state, updates.slice(collab.getSyncedVersion(peer.state))))
        for (const update of collab.sendableUpdates(peer.state)) {
          updates.push({ changes: update.changes, clientID: update.clientID })
          authority = update.changes.apply(authority)
        }
        peer.dispatch(collab.receiveUpdates(peer.state, updates.slice(collab.getSyncedVersion(peer.state))))
      }
      if (peers[0].state.doc.toString() !== authority.toString()) throw new Error('The peers are out of sync')
      for (const peer of peers) destroy(peer)
    },
  },
  'state-only-transactions': {
    run: () => {
      let current = state.EditorState.create({ doc, extensions: [setup(), javascript.javascript()] })
      for (let i = 0; i < 10; i++)
        current = current.update({ changes: { from: i, insert: 'x' }, effects: state.StateEffect.appendConfig.of(plugin()) }).state
      state.EditorState.fromJSON(
        current.toJSON({ history: commands.historyField }),
        { extensions: setup() },
        { history: commands.historyField },
      )
    },
  },
  'repeated-tooltip-toggle': {
    run: async () => {
      const view = getShared()
      for (let i = 0; i < 3; i++) {
        view.dispatch({ effects: slot.reconfigure(tooltipAt({ strictSide: i % 2 === 0 })) })
        await frame()
      }
      view.dispatch({ effects: slot.reconfigure([]) })
      await frame()
    },
  },
} satisfies Record<string, Scenario>)
