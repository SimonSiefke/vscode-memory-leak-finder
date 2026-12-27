---
title: "I removed the element. Why is it still in the heap?"
description: "Two calls to bind look identical in a code review. The browser sees two different listeners."
date: "2026-12-27"
tags: ["Browser", "DOM"]
---

Remove a preview from a page and resize the window. If the preview still gets a resize event, you have a much nicer reproduction than a slowly growing memory graph.

Try this in a blank page.

```js
class Preview {
  element = document.createElement('aside')

  constructor() {
    document.body.append(this.element)
    window.addEventListener('resize', this.layout.bind(this))
  }

  layout() {
    console.count('layout')
    this.element.style.width = window.innerWidth / 2 + 'px'
  }

  close() {
    window.removeEventListener('resize', this.layout.bind(this))
    this.element.remove()
  }
}

for (let i = 0; i < 3; i++) new Preview().close()
window.dispatchEvent(new Event('resize'))
```

Three calls to `layout`. The page is empty.

![The path from document.body to the aside is gone. Window still reaches the aside through the bound callback and Preview.](./images/detached-preview.svg)

## Read the retaining path backwards

Look for a detached `aside` in a heap snapshot. Which object has a field pointing to it? A `Preview`. Who still needs the preview? The bound function needs it for `this`. And the window still has the function in its listener list.

The two calls to `bind` each create a fresh function. [Removing a listener](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/removeEventListener) requires the same callback and matching capture flag.

## Bind once

Add this field to `Preview`.

```js
onResize = this.layout.bind(this)
```

Use `this.onResize` in both listener calls. Reload the page to clear the old registrations and run the test again. One resize should be completely silent. Now leave one preview open as a control and check that it logs once.

A detached node can be perfectly useful. You might be about to insert it again. In this example the giveaway was that a window resize still did work for every preview the user had closed.
