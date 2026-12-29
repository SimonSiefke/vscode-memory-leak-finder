import { setTimeout } from 'node:timers/promises'
import type { TestContext } from '../types.ts'

export const skip = 1

const gitConfig = `[core]
	repositoryformatversion = 0
	filemode = true
	bare = false
	logallrefupdates = true
[user]
	name = Test User
	email = test@example.com
[remote "origin"]
	url = ./.git
	fetch = +refs/heads/*:refs/remotes/origin/*
[branch "main"]
	remote = origin
	merge = refs/heads/main
`

export const setup = async ({ ActivityBar, Editor, Git, SourceControl, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: '<h1>hello world</h1>',
      name: 'index.html',
    },
    {
      content: JSON.stringify({ 'git.autofetch': true, 'git.autofetchPeriod': 1 }, null, 2),
      name: '.vscode/settings.json',
    },
  ])
  await Git.init()
  await Workspace.add({ content: gitConfig, name: '.git/config' })
  await Git.add()
  await Git.commit('first commit')
  await ActivityBar.showSourceControl()
  await SourceControl.shouldHaveHistoryItem('first commit')
}

export const run = async (): Promise<void> => {
  // the repository is fetched every second
  await setTimeout(4000)
}
