import { element, until } from './ui.ts'

export const packages = { 'monaco-editor': '0.58.0' }

const source = String.raw`
const results = {
  $computeDiff: () => ({ identical: false, quitEarly: false, changes: [[1, 2, 1, 2, undefined]], moves: [] }),
  $computeLinks: () => [],
  $computeDefaultDocumentColors: () => [],
  $computeUnicodeHighlights: () => ({ ranges: [], hasMore: false, ambiguousCharacterCount: 0, invisibleCharacterCount: 0, nonBasicAsciiCharacterCount: 0 }),
  $computeMoreMinimalEdits: (uri, edits) => edits,
  $computeWordRanges: () => ({}),
  $findSectionHeaders: () => [],
  $textualSuggest: () => ({ words: ['apple', 'banana'], duration: 0 }),
}
onmessage = ({ data }) => {
  if (data?.type !== 0) return
  // Language services call their own methods through $fmr.
  const res = data.method === '$fmr' ? (/Diagnostics|Validation|InlayHints/i.test(data.args[0]) ? [] : undefined) : results[data.method]?.(...data.args)
  postMessage({ vsWorker: data.vsWorker, type: 1, seq: data.req, res, err: undefined })
}`

// Disposing an editor cancels its pending requests, and Monaco doesn't always handle that. The page would count it as a failure.
// Chrome calls the listeners of a window in the order they were added, so this has to run before the page adds its own.
const ignoreCanceled = (event: any) => {
  if ((event.reason ?? event.error)?.name !== 'Canceled') return
  // Chrome's console would keep the error otherwise.
  event.preventDefault()
  event.stopImmediatePropagation()
}
globalThis.addEventListener?.('unhandledrejection', ignoreCanceled)
globalThis.addEventListener?.('error', ignoreCanceled)

/** The scenarios are about the page. The worker only has to answer. */
export const setupPage = () => {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  ;(globalThis as any).MonacoEnvironment = { getWorker: () => new Worker(url) }
}

export const createContainer = () => element('div', 'width:600px;height:300px')

export const text = ['function first(a, b) {', '  return a + b', '}', '', 'const value = first(1, 2)', '// TODO text', '#ff0000'].join('\n')

export const visible = (selector: string) =>
  until(() => [...document.querySelectorAll<HTMLElement>(selector)].find((node) => node.offsetWidth > 0 && node.offsetHeight > 0))
