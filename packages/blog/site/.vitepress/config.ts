import { defineConfig } from 'vitepress'

const base = '/vscode-memory-leak-finder/blog/'
const siteUrl = `https://simonsiefke.github.io${base}`

export default defineConfig({
  lang: 'en-US',
  title: 'Memory Leak Finder Blog',
  description: 'Notes on finding and fixing memory leaks in JavaScript.',
  base,
  // Published to GitHub Pages together with the charts and the documentation.
  outDir: '../../../.vscode-charts/blog',
  cleanUrls: true,
  // The blog is always light.
  appearance: false,
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }]],
  markdown: {
    theme: 'github-light',
  },
  sitemap: { hostname: siteUrl },
  transformHead({ pageData }) {
    const { date, description, title } = pageData.frontmatter
    const url = siteUrl + pageData.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
    return [
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:type', content: date ? 'article' : 'website' }],
      ['meta', { property: 'og:title', content: title || 'Memory Leak Finder Blog' }],
      ['meta', { property: 'og:description', content: description || pageData.description }],
    ]
  },
})
