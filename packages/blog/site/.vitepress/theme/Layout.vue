<script setup lang="ts">
import { useData, useRoute, withBase } from 'vitepress'
import { computed } from 'vue'
import PostMeta from './PostMeta.vue'
import { data as posts } from './posts.data'

const { frontmatter, isDark, page, site } = useData()
const route = useRoute()
const project = 'https://github.com/SimonSiefke/vscode-memory-leak-finder'

const isHome = computed(() => frontmatter.value.home === true)
const index = computed(() => posts.findIndex((post) => withBase(post.url) === route.path.replace(/\.html$/, '')))
const post = computed(() => posts[index.value])
const newer = computed(() => posts[index.value - 1])
const older = computed(() => (index.value === -1 ? undefined : posts[index.value + 1]))
</script>

<template>
  <a class="SkipLink" href="#content">Skip to content</a>
  <header class="Header">
    <a class="Brand" :href="withBase('/')">{{ site.title }}</a>
    <nav aria-label="Main">
      <a href="/vscode-memory-leak-finder/docs/" target="_self">Docs</a>
      <a href="/vscode-memory-leak-finder/" target="_self">Charts</a>
      <a :href="project">GitHub</a>
      <button type="button" class="ThemeButton" :aria-pressed="isDark" aria-label="Dark theme" @click="isDark = !isDark">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5" />
          <path d="M9 2.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor" />
        </svg>
      </button>
    </nav>
  </header>

  <main id="content" tabindex="-1">
    <div v-if="page.isNotFound" class="Intro">
      <h1>Page not found</h1>
      <p><a :href="withBase('/')">See all posts</a></p>
    </div>

    <template v-else-if="isHome">
      <div class="Intro">
        <h1>{{ frontmatter.heading }}</h1>
        <p>{{ frontmatter.description }}</p>
      </div>
      <ol class="PostList">
        <li v-for="item of posts" :key="item.url">
          <article>
            <h2>
              <a :href="withBase(item.url)">{{ item.title }}</a>
            </h2>
            <p>{{ item.description }}</p>
            <PostMeta :post="item" />
          </article>
        </li>
      </ol>
    </template>

    <article v-else class="Post">
      <header>
        <h1>{{ frontmatter.title }}</h1>
        <PostMeta v-if="post" :post="post" />
      </header>
      <Content class="Prose" />
      <nav v-if="newer || older" class="Pager" aria-label="More posts">
        <a v-if="older" class="Older" :href="withBase(older.url)"><span>Older</span>{{ older.title }}</a>
        <a v-if="newer" class="Newer" :href="withBase(newer.url)"><span>Newer</span>{{ newer.title }}</a>
      </nav>
    </article>
  </main>

  <footer class="Footer">
    <p>
      Written while working on
      <a :href="project">vscode-memory-leak-finder</a>, an open source tool that finds memory leaks.
    </p>
  </footer>
</template>
