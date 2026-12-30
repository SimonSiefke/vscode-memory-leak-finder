# Blog

The blog is published at <https://simonsiefke.github.io/vscode-memory-leak-finder/blog/>, next to the charts and the [documentation](../docs/README.md). It uses VitePress with a small custom theme.

## Preview

```sh
npm run blog:dev --workspace packages/blog
```

`blog:build` writes the static site to `.vscode-charts/blog`, and `blog:preview` serves that build.

## Add a post

Add a Markdown file to `site/posts`. Its file name becomes the URL, and the post appears on the start page, newest first.

```md
---
title: Finding a leak in an event emitter
description: One or two sentences for the start page and search engines.
date: 2026-12-22
tags: [Node.js]
---

The first paragraph. The title is added by the theme, so start headings at `##`.
```

Posts of the same day are sorted by the optional `rank` field, lowest first.

## Figures

The components in `site/.vitepress/theme/figures` can be used in every post without an import, for example `<Bars>`, `<Lines>` and `<Timeline>`. Colors are defined in `figures.css` for both themes.

`Retainers` shows a video for each theme. After a change in `animations/` or in the timing in `cycles.ts`, render both videos again with `node animations/render.mjs`. It needs Google Chrome, and ffmpeg in the `PATH` or in `FFMPEG_PATH`.
