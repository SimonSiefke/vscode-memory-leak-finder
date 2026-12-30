const HtmlNamespace = 'http://www.w3.org/1999/xhtml'
const ElementNode = 1

// Elements in auxiliary windows belong to another realm, where instanceof against this
// realm's HTMLElement constructors is false. Check the node itself instead.
export const isHtmlElement = (value: unknown): value is HTMLElement => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const node = value as Element
  return node.nodeType === ElementNode && node.namespaceURI === HtmlNamespace
}

export const isHtmlElementWithTagName = (value: unknown, tagName: string): value is HTMLElement => {
  return isHtmlElement(value) && value.tagName === tagName
}
