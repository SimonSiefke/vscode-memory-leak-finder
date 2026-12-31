import { expect, jest, test } from '@jest/globals'
import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { run, setup } = await import(new URL('../../e2e/helpers/markdownEditing.ts', import.meta.url).href)

test('Markdown run waits until saving the unchanged document has finished', async () => {
  const workspacePath = await mkdtemp(join(tmpdir(), 'markdown-editing-run-'))
  const file = join(workspacePath, 'editing.md')
  const add = async ({ content, name }: { content: string; name: string }) => writeFile(join(workspacePath, name), content)
  try {
    let dirty = false
    const saveRequested = Promise.withResolvers<void>()
    const context = {
      Editor: {
        closeAllEditorGroups: async () => {},
        focus: async () => {},
        open: async () => {},
        press: async () => {
          dirty = false
        },
        // The command returns while the save is still running.
        save: jest.fn(async () => {
          saveRequested.resolve()
        }),
        setCursor: async () => {},
        shouldContainText: async () => {},
        typeCharacters: async () => {
          dirty = true
        },
      },
      SideBar: { hide: async () => {} },
      SourceControl: { shouldHaveRepositoryCount: async () => {}, show: async () => {} },
      Workbench: {
        evaluate: async ({ expression }: { expression: string }) => {
          if (expression.includes('dirty')) return dirty
          return dirty ? 'typed' : 'clean'
        },
      },
      Workspace: {
        add,
        getWorkspacePath: () => workspacePath,
        initializeGitRepository: async () => {
          const { execFileSync } = await import('node:child_process')
          for (const args of [['init'], ['config', 'user.name', 'Test'], ['config', 'user.email', 'test@example.com']]) {
            execFileSync('git', args, { cwd: workspacePath })
          }
        },
        setFiles: async (files: { content: string; name: string }[]) => {
          await add(files[0])
        },
        writeFile: async (name: string, content: string) => add({ content, name }),
      },
    }
    await setup(context, { gitEnabled: false, tracked: false })
    let finished = false
    const running = run(context).then(() => {
      finished = true
    })
    await saveRequested.promise
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(finished).toBe(false)
    const content = await readFile(file, 'utf8')
    await writeFile(file, content)
    await utimes(file, new Date(), new Date(Date.now() + 5000))
    await running
    expect(context.Editor.save).toHaveBeenCalledTimes(1)
  } finally {
    await rm(workspacePath, { force: true, recursive: true })
  }
})
