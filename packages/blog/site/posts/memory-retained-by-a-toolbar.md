---
title: Memory retained by one undisposed toolbar
description: A missing dispose call in the VS Code settings editor kept 84,998 objects after 37 cycles. The fix changed one line.
date: 2026-12-30
rank: 9
tags: [VS Code, Settings]
---

Each row in the VS Code settings editor has a small toolbar with a gear button. The toolbar was not disposed with its row. After opening Settings 37 times, 84,998 objects related to Settings were left in memory.

<Bars
  title="Objects left after opening Settings 37 times"
  caption="The remaining 1,332 of the 84,998 objects are not shown."
  :items="[
    { label: 'SettingsTreeSettingElement', value: 79452 },
    { label: 'SettingsTreeGroupElement', value: 4140 },
    { label: 'SettingsEditor2', value: 37 },
    { label: 'ModalEditorPart', value: 37 },
  ]"
/>

## Why a toolbar keeps the editor

A toolbar registers a hover for its button. The hover service lives as long as the window, and it keeps a map of all registered hovers:

<RetainingPath
  title="From the hover service to the settings"
  caption="Simplified. The real path has more objects between these."
  :nodes="[
    { name: 'HoverService', note: 'lives as long as the window', kind: 'live' },
    { via: '_managedHovers', name: 'ToolBar', note: 'one per settings row' },
    { via: 'editor group', name: 'ModalEditorPart', note: '37 after 37 cycles' },
    { via: 'settings editor', name: 'SettingsEditor2', note: '37 after 37 cycles' },
    { via: 'settings tree', name: 'SettingsTreeSettingElement', note: '79,452 after 37 cycles' },
  ]"
/>

One toolbar is enough to keep the complete editor, because the references lead from the toolbar to the editor group and from there to everything else.

## The fix

```ts
const toolbar = this.renderSettingToolbar(toolbarContainer) // [!code --]
const toolbar = toDispose.add(this.renderSettingToolbar(toolbarContainer)) // [!code ++]
```

This is the complete change of [#327909](https://github.com/microsoft/vscode/pull/327909) outside the tests. After the fix, none of the classes in the chart grow.

## Large counts and small causes

The class with the highest count is rarely the cause. A settings element is plain data and doesn't register anything. The useful rows are those that grow by exactly 37, such as `ModalEditorPart`. They show that the whole editor stays alive, so the next step is to find what holds the editor.

The reverse is also true. The number of leaked objects says little about how difficult a leak is to fix.
