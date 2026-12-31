import { copyFile, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { escapeHtml } from '../EscapeHtml/EscapeHtml.ts'
import * as Root from '../Root/Root.ts'

const siteUrl = 'https://simonsiefke.github.io/vscode-memory-leak-finder/'
const titleSuffix = ' | VScode Memory Leak Finder'
const homeTitle = 'Charts'
const primaryPages = ['index.html', 'startup-performance/index.html', 'instruction-count/index.html', 'css-selector-stats/index.html']
const reportGroups = [
  ['renderer', 'Renderer'],
  ['extension-host', 'Extension Host'],
  ['general', 'General'],
  ['node', 'Node'],
  ['bun', 'Bun'],
  ['shared-process', 'Shared Process'],
  ['pty-host', 'PTY Host'],
  ['integrated-browser', 'Integrated Browser'],
] as const

const getReportGroup = (page: string): (typeof reportGroups)[number][0] => {
  // The home page shows renderer memory leak charts.
  if (page === 'index.html') return 'renderer'
  if (primaryPages.includes(page) || page === 'map-and-set-size/index.html') return 'general'
  const directory = page.split('/')[0]
  return reportGroups.find(([id]) => id === directory)?.[0] ?? 'renderer'
}

const pageUrl = (page: string): string =>
  siteUrl +
  page
    .replace(/index\.html$/, '')
    .split('/')
    .map(encodeURIComponent)
    .join('/')

const pageLabel = (path: string): string => {
  if (path === 'index.html') return 'Memory leak charts'
  if (path === 'startup-performance/index.html') return 'Startup performance'
  if (path === 'instruction-count/index.html') return 'Instruction counts by test'
  if (path === 'css-selector-stats/index.html') return 'Slowest CSS selectors'
  return path
    .replace(/\/index\.html$/, '')
    .split('/')
    .map((part) => part.replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase()))
    .join(' / ')
}

// Run after all report generators so every page has the same menu and only links to available reports.
export const applySiteLayout = async (basePath = join(Root.root, '.vscode-charts')): Promise<void> => {
  const files = await readdir(basePath, { recursive: true })
  const pages = files
    .filter((file) => file === 'index.html' || file.endsWith('/index.html') || file.endsWith('\\index.html'))
    .map((file) => file.replaceAll('\\', '/'))
  pages.sort((a, b) => {
    const rank = (page: string) => (primaryPages.includes(page) ? primaryPages.indexOf(page) : primaryPages.length)
    return rank(a) - rank(b) || a.localeCompare(b)
  })
  const groupedPages = Object.groupBy(pages, getReportGroup)
  await writeFile(join(basePath, 'site.css'), await readFile(new URL('./site.css', import.meta.url), 'utf8'))
  await writeFile(join(basePath, 'site.js'), await readFile(new URL('./site.js', import.meta.url), 'utf8'))
  await copyFile(new URL('./favicon.svg', import.meta.url), join(basePath, 'favicon.svg'))

  for (const page of pages) {
    const filePath = join(basePath, page)
    const rootHref = relative(dirname(filePath), basePath).replaceAll('\\', '/') || '.'
    const href = (target: string) => `${rootHref}/${target.split('/').map(encodeURIComponent).join('/')}`
    const title = pageLabel(page)
    const menu = reportGroups
      .map(([id, label]) => {
        const links = groupedPages[id]?.map((target) => {
          const localPath = target.startsWith(`${id}/`) ? target.slice(id.length + 1) : target
          const linkLabel = localPath === 'index.html' && localPath !== target ? 'Overview' : pageLabel(localPath)
          return `<a href="${escapeHtml(href(target))}"${target === page ? ' aria-current="page"' : ''}>${escapeHtml(linkLabel)}</a>`
        })
        if (!links) return ''
        return `<div class="MenuGroup" role="group" aria-labelledby="menu-group-${id}">
  <div class="MenuHeading" id="menu-group-${id}">${label}</div>
  ${links.join('\n  ')}
</div>`
      })
      .join('\n')
    const header = `<a class="SkipLink" href="#page-content">Skip to content</a>
<header class="SiteHeader">
  <details class="SiteMenu">
    <summary aria-label="Open navigation menu"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 4.5h12M3 9h12M3 13.5h12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></summary>
    <nav aria-label="Reports">${menu}</nav>
  </details>
  <a class="SiteBrand" href="${escapeHtml(href('index.html'))}">VS Code Memory Leak Finder</a>
  <span class="SiteDivider" aria-hidden="true">/</span><span class="SitePage">${escapeHtml(title)}</span>
  <nav class="SiteLinks" aria-label="Main"><a href="${escapeHtml(`${rootHref}/blog/`)}">Blog</a></nav>
</header>`
    let html = await readFile(filePath, 'utf8')
    // The generator owns these documents; keeping this pass idempotent is useful for local previews.
    if (html.includes('class="SiteHeader"')) continue
    html = html.replace(/<title>([\s\S]*?)<\/title>/, (_match, title: string) => {
      // The suffix already names the project, so the home page only needs to say what it lists.
      const pageTitle = page === 'index.html' ? homeTitle : title.replace(/(?:\s*\|\s*VScode Memory Leak Finder)+$/, '')
      return `<title>${pageTitle}${titleSuffix}</title>`
    })
    const description =
      page === 'index.html'
        ? 'Explore VS Code memory leak and performance reports, including retained objects, event listeners, instruction counts, and CSS selector statistics.'
        : `${title}: explore memory leak and performance measurements from automated VS Code tests with VS Code Memory Leak Finder.`
    const metadata = `<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(pageUrl(page))}">
<link rel="sitemap" type="application/xml" href="${escapeHtml(siteUrl)}sitemap.xml">
<meta property="og:type" content="website">
<meta property="og:site_name" content="VS Code Memory Leak Finder">
<meta property="og:title" content="${escapeHtml(title)} | VS Code Memory Leak Finder">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(pageUrl(page))}">`
    html = html.replace('</head>', `${metadata}\n</head>`)
    html = html.replace('</head>', `<link rel="icon" type="image/svg+xml" href="${escapeHtml(href('favicon.svg'))}"></head>`)
    if (page !== 'index.html') html = html.replaceAll('VSCode Memory Leak Finder Charts', escapeHtml(title))
    html = html.replaceAll('<table>', '<div class="TableScroll"><table>').replaceAll('</table>', '</table></div>')
    html = html.replace(/<html(?: lang="en")?>/, '<html lang="en">')
    if (!html.includes('name="viewport"'))
      html = html.replace('</head>', '<meta name="viewport" content="width=device-width, initial-scale=1"></head>')
    html = html.replace('</head>', `<link rel="stylesheet" href="${escapeHtml(href('site.css'))}"></head>`)
    const contentClass = html.includes('class="Layout"') ? 'SiteContent SiteContentWithNavigation' : 'SiteContent'
    html = html.replace(/<body>/, `<body>${header}<div class="${contentClass}" id="page-content" tabindex="-1">`)
    html = html.replace('</body>', `</div><script src="${escapeHtml(href('site.js'))}"></script></body>`)
    await writeFile(filePath, html)
  }
  const urls = pages.map((page) => `  <url><loc>${escapeHtml(pageUrl(page))}</loc></url>`).join('\n')
  await writeFile(
    join(basePath, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  )
}
