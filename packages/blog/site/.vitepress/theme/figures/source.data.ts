import type { SiteConfig } from 'vitepress'
import { createMarkdownRenderer } from 'vitepress'

const source = `const window = new EventTarget()
const recentFiles = []
let theme

class Theme {}

class RecentFile {}

class Preview {
  constructor(path) {
    this.options = { path }
    window.addEventListener('resize', () => this.layout())
    window.addEventListener('focus', () => this.refresh())
  }
  layout() {}
  refresh() {}
  dispose() {}
}

export function openAndClose(path) {
  theme ??= new Theme()
  recentFiles.push(new RecentFile())
  if (recentFiles.length > 5) recentFiles.shift()
  const preview = new Preview(path)
  preview.dispose()
}`

declare const data: string
export { data }

/** Highlights the code of SourceTowers at build time, with the same colors as the code blocks in the posts. */
export default {
  async load(): Promise<string> {
    const { markdown, srcDir } = (globalThis as unknown as { VITEPRESS_CONFIG: SiteConfig }).VITEPRESS_CONFIG
    const renderer = await createMarkdownRenderer(srcDir, markdown)
    const html = renderer.render(`\`\`\`js\n${source}\n\`\`\``)
    const code = /<code[^>]*>([\s\S]*)<\/code>/.exec(html)
    if (!code) {
      throw new Error('Expected a highlighted code block')
    }
    return code[1]
  },
}
