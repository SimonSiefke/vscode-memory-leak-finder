---
title: Disposables in virtual lists
description: Virtual lists reuse row templates. Why each template needs a second store for the element that it currently shows.
date: 2026-12-30
rank: 10
tags: [VS Code, DOM]
---

A virtual list creates DOM elements only for the visible rows. When a row scrolls out of view, the list uses its elements for another row. In VS Code, these reusable elements are called a template.

A renderer therefore works with two lifetimes. The template lives as long as the list. The element in it changes with each scroll.

<VirtualList />

## The leak

This renderer registers a hover for each row in the store of the template:

```ts
renderElement(match: Match, index: number, template: MatchTemplate): void {
  template.label.textContent = match.text
  template.disposables.add(this.hoverService.setupManagedHover(delegate, template.label, match.text))
}
```

Every render adds a hover. Nothing removes the previous one until the list is closed. The number grows while the user scrolls, although the number of rows on the screen stays the same.

## Two stores

Give each template a second store for the current element, and clear it when the element leaves:

```ts
renderTemplate(container: HTMLElement): MatchTemplate {
  const templateDisposables = new DisposableStore()
  const elementDisposables = templateDisposables.add(new DisposableStore())
  const label = append(container, $('span.label'))
  return { label, templateDisposables, elementDisposables }
}

renderElement(match: Match, index: number, template: MatchTemplate): void {
  template.label.textContent = match.text
  template.elementDisposables.add(this.hoverService.setupManagedHover(delegate, template.label, match.text))
}

disposeElement(match: Match, index: number, template: MatchTemplate): void {
  template.elementDisposables.clear()
}

disposeTemplate(template: MatchTemplate): void {
  template.templateDisposables.dispose()
}
```

The second store is registered in the first one, so closing the list also releases the visible rows.

Anything created in `renderElement` belongs in `elementDisposables`. Anything created in `renderTemplate` belongs in `templateDisposables`.

## Examples

This distinction was missing in [search results](https://github.com/microsoft/vscode/pull/282309), the [debug view](https://github.com/microsoft/vscode/pull/225334), the [Problems table](https://github.com/microsoft/vscode/pull/327885) and the [tunnel view](https://github.com/microsoft/vscode/pull/287142). In the Problems table, removing and adding a diagnostic with a link 37 times left 37 labels.

The same rule applies to other libraries that reuse rows. Cleanup has to run when a row is reused, not only when it is removed from the page.
