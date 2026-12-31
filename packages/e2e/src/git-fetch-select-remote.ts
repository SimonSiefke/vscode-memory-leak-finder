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
	url = ./origin.git
	fetch = +refs/heads/*:refs/remotes/origin/*
[remote "upstream"]
	url = ./upstream.git
	fetch = +refs/heads/*:refs/remotes/upstream/*
`

export const setup = async ({ ActivityBar, Editor, Git, SourceControl, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: '<h1>hello world</h1>',
      name: 'index.html',
    },
  ])
  await Git.init()
  await Workspace.add({ content: gitConfig, name: '.git/config' })
  await Git.add()
  await Git.commit('first commit')
  await ActivityBar.showSourceControl()
  await SourceControl.shouldHaveHistoryItem('first commit')
}

export const run = async ({ QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Git: Fetch', { stayVisible: true })
  await QuickPick.shouldHaveItem(' Fetch all remotes')
  await QuickPick.hide()
}
