import { createContentLoader } from 'vitepress'

export interface Post {
  readonly date: string
  readonly description: string
  readonly minutes: number
  readonly tags: readonly string[]
  readonly title: string
  readonly url: string
}

declare const data: readonly Post[]
export { data }

const wordsPerMinute = 220

export default createContentLoader('posts/*.md', {
  includeSrc: true,
  transform(pages): readonly Post[] {
    return pages
      .map(({ frontmatter, src = '', url }) => ({
        date: new Date(frontmatter.date).toISOString().slice(0, 10),
        description: frontmatter.description,
        minutes: Math.max(1, Math.round(src.split(/\s+/).length / wordsPerMinute)),
        tags: frontmatter.tags || [],
        title: frontmatter.title,
        url,
      }))
      .sort((a, b) => b.date.localeCompare(a.date))
  },
})
