import { basename } from 'node:path'
import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as InboxCanvasObserver from '../InboxCanvasObserver/InboxCanvasObserver.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

const workbench = '.agent-sessions-workbench'
const composer = `${workbench} .sessions-chat-widget .new-chat-widget-container`
const activeSession = `${workbench} .session-view.is-active`
const sessionRows = `${workbench} .sessions-list-control .monaco-list-row:has(.session-item)`
const sessionsHeader = `${workbench} .agent-sessions-header-row`
const sectionRows = `${workbench} .sessions-list-control .monaco-list-row.session-list-section-row`
const sessionMenu = '.context-view.monaco-menu-container:not(.chat-response-selection-menu) .actions-container'

// 'Done' is the archived section under the "done" archive wording.
export type InboxSection = 'Inbox' | 'Working' | 'On hold' | 'Acknowledged' | 'Done'
export type InboxTriageAction = 'Acknowledge' | 'Put on Hold' | 'Return to Inbox' | 'Mark as Done'

// Read the tree parent of a session row in one renderer task. A row's section is
// the closest preceding row with a lower aria-level; rows are ordered by index.
const sessionSectionExpression = (title: string) => `(() => {
  const rows = Array.from(document.querySelectorAll(${JSON.stringify(`${workbench} .sessions-list-control .monaco-list-row`)}))
    .sort((a, b) => Number(a.getAttribute('data-index')) - Number(b.getAttribute('data-index')))
  const index = rows.findIndex(row => row.querySelector('.session-item') && (row.getAttribute('aria-label') || '').startsWith(${JSON.stringify(`${title},`)}))
  if (index === -1) return { found: false }
  const level = Number(rows[index].getAttribute('aria-level'))
  for (let i = index - 1; i >= 0; i--) {
    if (Number(rows[i].getAttribute('aria-level')) < level) {
      return { found: true, section: rows[i].classList.contains('session-list-section-row') ? rows[i].querySelector('.session-section-label')?.textContent ?? null : null }
    }
  }
  return { found: true, section: null }
})()`

// Resolve and activate the live menu row in one renderer task. Workspace discovery
// can replace the menu between separate locator readiness and click RPCs.
export const openWorkspaceFolder = async (page: any): Promise<void> => {
  await page.evaluateInMainWorld({
    awaitPromise: true,
    expression: `(async () => {
      const selector = ${JSON.stringify(`${composer} .sessions-workspace-picker-trigger a[aria-haspopup="listbox"]`)}
      const deadline = Date.now() + 15_000
      let lastOpen = -Infinity
      while (Date.now() < deadline) {
        const option = Array.from(document.querySelectorAll('.context-view .monaco-list-row')).find(element =>
          (element.querySelector('.label-name')?.textContent === 'Open Folder...' ||
            /^Open Folder\\.\\.\\.(,|$)/.test(element.getAttribute('aria-label') || '')) && element.getClientRects().length)
        if (option) { option.click(); return }
        const trigger = document.querySelector(selector)
        if (!trigger) throw new Error('No new-session workspace picker')
        if (trigger.getAttribute('aria-expanded') !== 'true' && Date.now() - lastOpen >= 250) {
          trigger.click()
          lastOpen = Date.now()
        }
        await new Promise(resolve => requestAnimationFrame(resolve))
      }
      throw new Error('No live Open Folder workspace option')
    })()`,
  })
}

export const selectLocalEnvironment = async (page: any, expect: any): Promise<void> => {
  const environment = page.locator(
    `${composer} [data-session-picker-id="sessions.focusNewSessionEnvironmentPicker"] a[aria-haspopup="listbox"]`,
  )
  const local = page.locator('.context-view .monaco-list-row', { hasText: 'This Computer' })
  const deadline = Date.now() + 60_000
  await expect(environment).toBeVisible({ timeout: 60_000 })
  while (Date.now() < deadline) {
    try {
      await environment.click()
      await expect(page.locator('.context-view [aria-label="Environment"]')).toBeVisible()
      if (await local.count()) {
        await local.click()
        await expect(environment).toHaveText('This Computer')
        return
      }
    } catch (error) {
      // Discovery may remove this row after count() but before native click().
      // Retry only this setup race; unexpected errors still fail the scenario.
      if (!String(error).includes('element not found') || !String(error).includes('This Computer')) throw error
    }
    await page.keyboard.press('Escape')
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('Local Agents environment did not become available')
}

export const create = (params: CreateParams) => {
  const { expect, ideVersion, page } = params
  const customizations = page.locator(`${workbench} .ai-customization-management-editor`)
  const pluginList = customizations.locator('.plugin-content-container > .plugin-list-widget')
  const pluginName = (name: string) => pluginList.locator('.plugin-installed-item .plugin-list-item-name', { hasExactText: name })
  const canvasObserver = InboxCanvasObserver.create(page)
  const rowFor = (title: string) => page.locator(sessionRows, { hasText: title })
  // Deletes the chat in the list, the notice still offers to undo it.
  const hideChat = async (title: string) => {
    const row = rowFor(title)
    await expect(row).toBeVisible({ timeout: 30_000 })
    // Chat also keeps a hidden response-selection menu in the document.
    const menu = page.locator('.context-view.monaco-menu-container:not(.chat-response-selection-menu) .actions-container')
    await row.click({ button: 'right' })
    await expect(menu).toBeVisible()
    const deleteAction = menu.locator('.action-menu-item', { hasText: 'Delete...' })
    // Menus ignore mouse moves with zero movement; hover selects the item
    // for keyboard activation without racing the delayed mouse-up handler.
    await deleteAction.hover({ movementX: 1, movementY: 1 })
    await expect(menu.locator('.action-item.focused')).toHaveText(/Delete\.\.\./)
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
    await page.waitForIdle()
    const deadline = Date.now() + 30_000
    for (let attempt = 0; ; attempt++) {
      try {
        await expect(row).toHaveCount(0, { timeout: Math.max(1, deadline - Date.now()) })
        break
      } catch (error) {
        // CDP can lose the promise for this read-only assertion during GC.
        // Retry the assertion within its original deadline, never the deletion.
        if (attempt >= 2 || Date.now() >= deadline || !String(error).includes('Promise was collected')) throw error
        console.warn('AgentsWindow.deleteChat: retrying a collected DevTools assertion promise')
      }
    }
  }
  const focusInput = async (input: any) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await page.waitForIdle()
        await input.focus()
        await page.waitForIdle()
        await expect(input).toBeFocused()
        break
      } catch (error) {
        if (attempt === 2) throw error
      }
    }
  }
  const typeMessage = async (editor: any, message: string) => {
    await expect(editor).toBeVisible({ timeout: 60_000 })
    const input = editor.locator('.native-edit-context')
    await focusInput(input)
    await input.type(message)
    await page.waitForIdle()
    await expect(editor.locator('.view-lines')).toHaveText(message.replaceAll(' ', '\u00a0'))
  }
  return {
    async shouldBeVisible() {
      await expect(page.locator(workbench)).toBeVisible({ timeout: 60_000 })
    },
    async shouldHaveInstalledPlugin(name: string, installed: boolean) {
      await expect(pluginList).toBeVisible({ timeout: 30_000 })
      const plugin = pluginName(name)
      if (installed) {
        await expect(plugin).toBeVisible({ timeout: 30_000 })
      } else {
        await expect(plugin).toBeHidden({ timeout: 30_000 })
      }
    },
    async uninstallPlugin(name: string) {
      await expect(pluginName(name)).toBeVisible()
      await pluginName(name).click()
      const detail = customizations.locator('.embedded-plugin-detail')
      await expect(detail.locator('.embedded-detail-name')).toHaveText(name)
      const uninstall = detail.locator('[aria-label="Uninstall"]')
      await expect(uninstall).toBeVisible()
      await uninstall.click()
      await this.shouldHaveInstalledPlugin(name, false)
    },
    async closePluginManagement() {
      const close = page.locator(`${workbench} .modal-editor-action-container .action-label.codicon-close`)
      await expect(close).toBeVisible()
      await close.click()
      await expect(customizations).toBeHidden()
    },
    async shouldHaveTitleBarAccountWidgetVisibility(visible: boolean) {
      const widget = page.locator(`${workbench} .part.titlebar .sessions-account-titlebar-widget`)
      if (visible) {
        await expect(widget).toBeVisible()
      } else {
        await expect(widget).toBeHidden()
      }
    },
    async newChat() {
      const button = page.locator(`${workbench} [aria-label^="New Session"]`).first()
      await expect(button).toBeVisible({ timeout: 60_000 })
      await page.waitForIdle()
      await button.click()
      await page.waitForIdle()
      await this.shouldHaveNewChat()
    },
    async selectWorkspace(path: string, readinessDirectory: string) {
      await selectLocalEnvironment(page, expect)
      const picker = page.locator(`${composer} .sessions-workspace-picker-trigger a[aria-haspopup="listbox"]`).first()
      for (let attempt = 0; ; attempt++) {
        await openWorkspaceFolder(page)
        const input = page.locator('.quick-input-widget input[placeholder="Folder path"]')
        await expect(input).toBeVisible()
        await expect(page.locator('.quick-input-widget .quick-input-list .monaco-list-row').first()).toBeVisible()
        await input.focus()
        const entry = page.locator('.quick-input-widget .quick-input-list .label-name', { hasExactText: readinessDirectory })
        const folderDeadline = Date.now() + 20_000
        while (true) {
          await input.fill(`${path}/`)
          try {
            await expect(entry).toBeVisible({ timeout: 1000 })
            await expect(input).toHaveValue(`${path}/`)
            break
          } catch (error) {
            if (Date.now() >= folderDeadline) throw error
          }
        }
        const confirm = page.locator('.quick-input-widget .quick-input-action .monaco-button', { hasExactText: 'OK' })
        await confirm.click()
        await expect(input).toBeHidden()
        try {
          await expect(picker).toHaveText(basename(path), { timeout: 5_000 })
          return
        } catch (error) {
          // The previous session's asynchronous removal can reset a new draft's workspace.
          // Retry only workspace selection, before creating any session or terminal.
          if (attempt >= 2) throw error
        }
      }
    },
    async selectNoWorkspace() {
      await this.selectNoWorkspaceOption()
      if (ideVersion.minor < 151) {
        return
      }
      // Newer versions preselect the cloud environment, which has no models without an account.
      const environment = page.locator(
        `${composer} [data-session-picker-id="sessions.focusNewSessionEnvironmentPicker"] a[aria-haspopup="listbox"]`,
      )
      await expect(environment).toBeVisible({ timeout: 60_000 })
      if ((await environment.textContent()).trim() !== 'This Computer') {
        await selectLocalEnvironment(page, expect)
        await this.selectNoWorkspaceOption()
      }
    },
    async selectNoWorkspaceOption() {
      const picker = page
        .locator(
          `${composer} .sessions-chat-workspace-picker > a[role="button"], ${composer} .sessions-workspace-picker-trigger a[role="button"]`,
        )
        .first()
      await expect(picker).toBeVisible({ timeout: 60_000 })
      if (/^(Chat|No workspace)$/i.test((await picker.textContent()).trim())) {
        await expect(picker).toHaveText(/^(Chat|No workspace)$/i)
        return
      }
      // Workspace discovery can rerender the trigger and dismiss its menu.
      // Reopen only a closed menu until the actual option becomes ready.
      await page.evaluateInMainWorld({
        awaitPromise: true,
        expression: `(async () => {
          const selector = ${JSON.stringify(`${composer} .sessions-workspace-picker-trigger a[aria-haspopup="listbox"], ${composer} .sessions-chat-workspace-picker > a[role="button"]`)}
          const deadline = Date.now() + 15_000
          let lastOpen = 0
          while (Date.now() < deadline) {
            const option = Array.from(document.querySelectorAll('.context-view [role="option"]')).find(element =>
              /^(No workspace|Chat)(,|$)/i.test(element.getAttribute('aria-label') || '') && element.getClientRects().length)
            if (option) { option.click(); return }
            const trigger = document.querySelector(selector)
            if (trigger?.getAttribute('aria-expanded') !== 'true' && Date.now() - lastOpen > 250) {
              if (!trigger) throw new Error('No new-session workspace picker')
              trigger.click()
              lastOpen = Date.now()
            }
            await new Promise(resolve => requestAnimationFrame(resolve))
          }
          throw new Error('No visible Chat / No workspace option')
        })()`,
      })
      await expect(picker).toHaveText(/^(Chat|No workspace)$/i)
    },
    async shouldHaveNewChat() {
      await expect(page.locator(composer)).toBeVisible({ timeout: 60_000 })
      await expect(page.locator(`${composer} .monaco-editor[role="code"] .view-lines`)).toHaveText('')
    },
    async typeDraft(message: string) {
      await typeMessage(page.locator(`${composer} .monaco-editor[role="code"]`), message)
    },
    async clearDraft() {
      const input = page.locator(`${composer} .native-edit-context`)
      await focusInput(input)
      await QuickPick.create(params).executeCommand(WellKnownCommands.SelectAll, { pressKeyOnce: true })
      await page.keyboard.press('Backspace')
      await page.waitForIdle()
      await expect(page.locator(`${composer} .monaco-editor[role="code"] .view-lines`)).toHaveText('')
    },
    async shouldHaveSendDisabled() {
      const send = page.locator(
        `${composer} .sessions-chat-send-button .monaco-button, ${composer} .chat-execute-toolbar .action-label.codicon-arrow-up-compact`,
      )
      await expect(send).toHaveClass('disabled')
    },
    async sendNewChat(message: string) {
      await this.typeDraft(message)
      const send = page.locator(
        `${composer} .sessions-chat-send-button .monaco-button:not(.disabled), ${composer} .chat-execute-toolbar .action-item:not(.disabled) > .action-label.codicon-arrow-up-compact`,
      )
      await expect(send).toBeVisible({ timeout: 60_000 })
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await page.waitForIdle()
          await send.focus()
          await expect(send).toBeFocused()
          await page.waitForIdle()
          await send.click()
          await expect(page.locator(composer)).toBeHidden({ timeout: 15_000 })
          break
        } catch (error) {
          // A completed send can replace the composer before its final idle check.
          // Never retry the action once the actual request has appeared.
          if (await page.locator(`${activeSession} .interactive-request .rendered-markdown`, { hasText: message }).count()) break
          if (attempt === 2) throw error
        }
      }
      await this.shouldHaveRequest(message)
    },
    async sendMessage(message: string) {
      const editor = page.locator(`${activeSession} .interactive-input-part .monaco-editor[role="code"]`)
      await typeMessage(editor, message)
      const send = page.locator(
        `${activeSession} .chat-execute-toolbar .action-item:not(.disabled) > .action-label.codicon-arrow-up-compact`,
      )
      await expect(send).toBeVisible({ timeout: 60_000 })
      await send.click()
      await this.shouldHaveRequest(message)
      await expect(editor.locator('.view-lines')).toHaveText('')
    },
    async shouldHaveRequest(message: string) {
      await expect(page.locator(`${activeSession} .interactive-request .rendered-markdown`, { hasText: message })).toBeVisible({
        timeout: 60_000,
      })
    },
    async shouldHaveReply(text: string, count = 1) {
      const replies = page.locator(`${activeSession} .interactive-response .rendered-markdown`, { hasText: text })
      await expect(replies).toHaveCount(count, { timeout: 90_000 })
      await expect(replies.nth(count - 1)).toBeVisible()
      await expect(page.locator(`${activeSession} .chat-execute-toolbar .codicon-stop-circle`)).toBeHidden({ timeout: 30_000 })
    },
    async shouldHaveSession(title: string) {
      await expect(rowFor(title)).toBeVisible({ timeout: 30_000 })
    },
    async openChat(title: string) {
      await rowFor(title).click()
      await this.shouldHaveRequest(title)
    },
    async openChatWithTerminalCommand(title: string) {
      await rowFor(title).click()
      await expect(page.locator(`${sessionRows}.selected`, { hasText: title })).toBeVisible({ timeout: 30_000 })
      await this.shouldHaveTerminalCommands(1)
    },
    async shouldHaveCanvasEditor(visible: boolean) {
      const canvas = page.locator(`${workbench} .part.editor .session-canvas-editor`)
      if (visible) await expect(canvas).toBeVisible()
      else await expect(canvas).toBeHidden()
    },
    armCanvasObserver: () => canvasObserver.arm(),
    keepCanvasObserver: (title: string) => canvasObserver.keep(title),
    disposeCanvasObservers: () => canvasObserver.dispose(),
    async showInboxEvidence(title: string) {
      await QuickPick.create(params).executeCommand('Agents: Show Inbox', { pressKeyOnce: true })
      const done = page.locator('[role="tab"][id$="-done"]')
      await expect(done).toBeVisible({ timeout: 30_000 })
      await done.click()
      const item = page.locator('.inbox-notifications-item', { hasText: title })
      await expect(item).toBeVisible()
      await item.click()
      await expect(page.locator('.inbox-evidence-canvas-controls [role="button"]', { hasText: 'Inbox contract canvas' })).toBeVisible()
    },
    async presentInboxCanvas() {
      const button = page.locator('.inbox-evidence-canvas-controls [role="button"]', { hasText: 'Inbox contract canvas' })
      await expect(button).toBeVisible()
      await expect(button).toHaveAttribute('aria-disabled', 'false')
      await button.click()
      await expect(page.locator('.inbox-evidence-native-canvas')).toBeVisible()
    },
    async hideInboxCanvas() {
      const hide = page.locator('.inbox-evidence-canvas-controls [role="button"]', { hasText: 'Hide canvas' })
      await expect(hide).toBeVisible()
      await hide.click()
      await expect(page.locator('.inbox-evidence-native-canvas')).toHaveCount(0)
    },
    async closeInboxEvidence() {
      const close = page.locator('[role="button"][aria-label="Close Evidence"]')
      await expect(close).toBeVisible()
      await close.click()
      await expect(page.locator('.inbox-evidence-canvases')).toHaveCount(0)
    },
    async toggleInbox() {
      // 1.148 renamed the toggle and reshaped the Inbox sections and item actions.
      if (!ideVersion || ideVersion.major !== 1 || ideVersion.minor < 148) {
        throw new Error(`Inbox triage requires VS Code 1.148 or later, got ${ideVersion?.major}.${ideVersion?.minor}`)
      }
      const toggle = page.locator(`${sessionsHeader} .action-label.codicon-inbox[aria-label^="Toggle Inbox"]`)
      await expect(toggle).toBeVisible({ timeout: 30_000 })
      const wasInbox = (await page.locator(`${sessionsHeader}.inbox-layout`).count()) > 0
      await page.waitForIdle()
      await toggle.click()
      await page.waitForIdle()
      await this.shouldBeInInboxMode(!wasInbox)
    },
    async shouldBeInInboxMode(enabled: boolean) {
      const toggle = page.locator(`${sessionsHeader} .action-label.codicon-inbox[aria-label^="Toggle Inbox"]`)
      const label = enabled ? 'Inbox' : 'Sessions'
      await expect(page.locator(`${sessionsHeader} .agent-sessions-header-label`)).toHaveText(label)
      await expect(page.locator(`${workbench} .sessions-list-control .monaco-list[aria-label="${label}"]`)).toBeVisible()
      if (enabled) {
        await expect(page.locator(`${sessionsHeader}.inbox-layout`)).toBeVisible()
        await expect(toggle).toHaveClass('checked')
      } else {
        await expect(page.locator(`${sessionsHeader}.inbox-layout`)).toHaveCount(0)
        await expect(page.locator(`${sessionsHeader} .action-label.codicon-inbox.checked`)).toHaveCount(0)
      }
    },
    async expandSection(section: InboxSection) {
      // On hold, Acknowledged and Done start collapsed; expand only a collapsed section.
      const collapsed = page.locator(`${sectionRows}[aria-expanded="false"][aria-label^="${section}, "]`)
      if (await collapsed.count()) {
        await collapsed.click()
        await page.waitForIdle()
      }
      await expect(page.locator(`${sectionRows}[aria-expanded="true"][aria-label^="${section}, "]`)).toBeVisible()
    },
    async shouldHaveSessionInSection(title: string, section: InboxSection) {
      await expect(page.locator(`${sectionRows}[aria-label^="${section}, "]`)).toBeVisible({ timeout: 30_000 })
      await this.expandSection(section)
      await expect(rowFor(title)).toBeVisible({ timeout: 30_000 })
      const deadline = Date.now() + 15_000
      let actual: { found: boolean; section?: string | null } = { found: false }
      while (Date.now() < deadline) {
        actual = await page.evaluateInMainWorld({ expression: sessionSectionExpression(title) })
        if (actual.found && actual.section === section) return
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      throw new Error(`Expected session "${title}" in section "${section}", found ${actual.found ? `"${actual.section}"` : 'no row'}`)
    },
    async shouldHaveSectionCount(section: InboxSection, count: number) {
      if (count === 0) {
        // Empty triage sections are removed; the Inbox section remains with no sessions.
        await expect(page.locator(`${sectionRows}[aria-label^="${section}, "]:not([aria-label="${section}, 0"])`)).toHaveCount(0, {
          timeout: 30_000,
        })
      } else {
        await expect(page.locator(`${sectionRows}[aria-label="${section}, ${count}"]`)).toBeVisible({ timeout: 30_000 })
      }
    },
    async triageSession(title: string, action: InboxTriageAction) {
      const row = rowFor(title)
      const menu = page.locator(sessionMenu)
      await expect(row).toBeVisible({ timeout: 30_000 })
      // Item actions apply to the whole selection, and triage auto-advances it.
      // Select only the target so a single-session action cannot move a peer.
      await page.waitForIdle()
      await row.click()
      await page.waitForIdle()
      await expect(page.locator(`${sessionRows}.selected`)).toHaveCount(1)
      await expect(page.locator(`${sessionRows}.selected`, { hasText: title })).toHaveCount(1)
      await row.click({ button: 'right' })
      await expect(menu).toBeVisible()
      const item = menu.locator('.action-menu-item', { hasText: action })
      await expect(item).toBeVisible()
      // Menus ignore mouse moves with zero movement; hover selects the item
      // for keyboard activation without racing the delayed mouse-up handler.
      await item.hover({ movementX: 1, movementY: 1 })
      await expect(menu.locator('.action-item.focused .action-label')).toHaveText(action)
      await page.keyboard.press('Enter')
      await expect(menu).toBeHidden()
      await page.waitForIdle()
    },
    async archiveChat(title: string) {
      const row = rowFor(title)
      const menu = page.locator('.context-view.monaco-menu-container:not(.chat-response-selection-menu) .actions-container')
      await row.click({ button: 'right' })
      await expect(menu).toBeVisible()
      const action = menu.locator('.action-menu-item', { hasText: 'Archive' })
      await action.hover({ movementX: 1, movementY: 1 })
      await expect(menu.locator('.action-item.focused .action-label')).toHaveText('Archive')
      await page.keyboard.press('Enter')
      await expect(menu).toBeHidden()
      // Archiving moves the row into a collapsed Archived section.
      if (!(await row.count())) {
        const archived = page.locator(`${workbench} .sessions-list-control .session-section-label`, { hasExactText: 'Archived' })
        await expect(archived).toBeVisible()
        await archived.click()
      }
      await expect(row).toBeVisible()
      await row.click({ button: 'right' })
      await expect(menu.locator('.action-menu-item', { hasText: 'Unarchive' })).toBeVisible()
      await page.keyboard.press('Escape')
    },
    async deleteChat(title: string) {
      await hideChat(title)
      // The session is only hidden while Undo is offered, dismissing the notice deletes it.
      const dismissNotice = page.locator('.sessions-list-notification .codicon-close')
      if (await dismissNotice.isVisible()) {
        await dismissNotice.click()
        await expect(page.locator('.sessions-list-notification')).toBeHidden()
        await page.waitForIdle()
      }
    },
    async deleteChatAndUndo(title: string) {
      await hideChat(title)
      const notice = page.locator('.sessions-list-notification')
      await notice.locator('text=Undo').click()
      await expect(notice).toBeHidden()
      await expect(rowFor(title)).toBeVisible()
      await page.waitForIdle()
    },
    // A new session moves focus asynchronously, which closes a quick pick opened too early.
    async focusComposer() {
      await focusInput(page.locator(`${composer} .native-edit-context`))
    },
    async setSideBarVisible(visible: boolean) {
      await QuickPick.create(params).executeCommand('View: Toggle Side Bar', { pressKeyOnce: true })
      const part = page.locator(`${workbench} .part.sidebar`)
      if (visible) await expect(part).toBeVisible()
      else await expect(part).toBeHidden()
      await page.waitForIdle()
    },
    async setSidePanelVisible(visible: boolean) {
      const part = page.locator(`${workbench} .part.auxiliarybar`)
      if ((await part.isVisible()) !== visible) {
        await QuickPick.create(params).executeCommand('View: Toggle Side Panel', { pressKeyOnce: true })
      }
      if (visible) await expect(part).toBeVisible()
      else await expect(part).toBeHidden()
      await page.waitForIdle()
    },
    async openChangedFile(name: string) {
      // opening a file can switch the side panel to the files view
      await QuickPick.create(params).executeCommand('Changes: Focus on Changes View', { pressKeyOnce: true })
      const row = page.locator(`${workbench} .part.auxiliarybar .changes-file-list .monaco-list-row`, { hasText: name })
      await expect(row).toBeVisible({ timeout: 30_000 })
      await row.click()
      const tab = page.locator(`${workbench} .tab.active`, { hasText: name })
      await expect(tab).toBeVisible()
      await expect(page.locator(`${workbench} .monaco-diff-editor`)).toBeVisible()
      await page.waitForIdle()
    },
    async setPanelVisible(visible: boolean) {
      await QuickPick.create(params).executeCommand('View: Toggle Panel Visibility', { pressKeyOnce: true })
      const part = page.locator(`${workbench} .part.panel`)
      if (visible) await expect(part).toBeVisible()
      else await expect(part).toBeHidden()
      await page.waitForIdle()
    },
    async setAquariumVisible(visible: boolean) {
      const toggle = page.locator(`${workbench} .agents-aquarium-toggle`)
      await expect(toggle).toBeVisible()
      await toggle.click()
      const active = page.locator(`${workbench} .aquarium-active`)
      await expect(active).toHaveCount(visible ? 1 : 0)
      await page.waitForIdle()
    },
    async setSessionOptionsVisible(visible: boolean) {
      const toggle = page.locator(`${composer} .new-chat-session-options-toggle`)
      await expect(toggle).toBeVisible()
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-label', visible ? 'Hide Session Options' : 'Show Session Options')
      await page.waitForIdle()
    },
    async openFindSession() {
      const trigger = page.locator(`${workbench} [aria-label^="Find Session"]`).first()
      await expect(trigger).toBeVisible({ timeout: 30_000 })
      await page.waitForIdle()
      await trigger.click()
      await expect(page.locator('.monaco-tree-type-filter').first()).toBeVisible()
      await page.waitForIdle()
    },
    async closeFindSession() {
      await page.keyboard.press('Escape')
      await expect(page.locator('.monaco-tree-type-filter')).toBeHidden()
      await page.waitForIdle()
    },
    async openSessionFilterMenu() {
      const trigger = page.locator(`${workbench} [aria-label="Filter Sessions"]`).first()
      await expect(trigger).toBeVisible({ timeout: 30_000 })
      await page.waitForIdle()
      await trigger.click()
      // Chat also keeps a hidden response-selection menu in the document.
      await expect(page.locator('.context-view.monaco-menu-container:not(.chat-response-selection-menu) .actions-container')).toBeVisible()
      await page.waitForIdle()
    },
    async closeSessionFilterMenu() {
      await page.keyboard.press('Escape')
      await expect(page.locator('.context-view.monaco-menu-container:not(.chat-response-selection-menu) .actions-container')).toBeHidden()
      await page.waitForIdle()
    },
    async openAddContextPicker() {
      const trigger = page.locator(`${workbench} [aria-label^="Add Context"]`).first()
      await expect(trigger).toBeVisible({ timeout: 30_000 })
      await page.waitForIdle()
      await trigger.click()
      await expect(page.locator('.quick-input-widget').first()).toBeVisible()
      await page.waitForIdle()
    },
    async closeAddContextPicker() {
      await page.keyboard.press('Escape')
      await expect(page.locator('.quick-input-widget')).toBeHidden()
      await page.waitForIdle()
    },
    // Waits until `count` terminal commands ran in the open chat and the turn ended.
    async shouldHaveTerminalCommands(count: number) {
      // Finished commands of the agent are collapsed to one line, commands of the user are shown directly.
      const collapsed = '.chat-terminal-thinking-collapsible'
      const commands = page.locator(
        `${activeSession} .interactive-response :is(${collapsed}, .chat-terminal-content-part:not(${collapsed} .chat-terminal-content-part))`,
      )
      await expect(commands).toHaveCount(count, { timeout: 60_000 })
      await expect(page.locator(`${activeSession} .chat-execute-toolbar .codicon-stop-circle`)).toBeHidden({ timeout: 60_000 })
      await page.waitForIdle()
    },
    async openAccountPanel() {
      const trigger = page.locator(`${workbench} .sessions-account-titlebar-widget`).first()
      await expect(trigger).toBeVisible({ timeout: 30_000 })
      await page.waitForIdle()
      await trigger.click()
      await expect(page.locator('.sessions-account-titlebar-panel-hover').first()).toBeVisible()
      await page.waitForIdle()
    },
    async closeAccountPanel() {
      await page.locator(`${workbench} .sessions-account-titlebar-widget`).first().click()
      await expect(page.locator('.sessions-account-titlebar-panel-hover')).toBeHidden()
      await page.waitForIdle()
    },
    async openSessionsPicker() {
      await QuickPick.create(params).showPicker('Agents: Show Sessions Picker', ' New Session')
    },
    async openAutomations() {
      await page.locator(`${workbench} .session-list-shortcut-row[aria-label="Automations"]`).click()
      await expect(page.locator(`${workbench} .automations-template-card`).first()).toBeVisible()
      await page.waitForIdle()
    },
    async shouldHaveAutomationsHidden() {
      await expect(page.locator(`${workbench} .automations-template-card`)).toHaveCount(0)
    },
  }
}
