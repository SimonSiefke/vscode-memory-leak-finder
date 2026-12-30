import type { TestContext } from '../types.ts'

export const skip = 1

// the repository only has a GitHub remote in its config, nothing is fetched or pushed
export const setup = async ({ ActivityBar, Git, QuickPick, SourceControl, Workspace }: TestContext): Promise<void> => {
  // the github extension only looks for repositories that are opened later when there is none at the start
  await Workspace.setFiles([])
  await QuickPick.waitForCommand('Publish to GitHub')
  await Workspace.setFiles([
    {
      content: `${JSON.stringify({ 'git.autofetch': false, 'github.branchProtection': false }, null, 2)}\n`,
      name: '.vscode/settings.json',
    },
    {
      content: '# Repository\n',
      name: 'repository/README.md',
    },
  ])
  await Git.initRepository('repository')
  await Workspace.add({
    content: `[core]
	repositoryformatversion = 0
	filemode = true
	bare = false
	logallrefupdates = true
[user]
	name = Test User
	email = test@example.com
[remote "origin"]
	url = https://github.com/example/example.git
	fetch = +refs/heads/*:refs/remotes/origin/*
`,
    name: 'repository/.git/config',
  })
  await QuickPick.waitForCommand('Git: Open Repository')
  await Git.openRepository('repository')
  await ActivityBar.showSourceControl()
  await SourceControl.shouldHaveRepositoryCount(1)
  // the command is not available while a git operation is running
  await QuickPick.waitForCommand('Git: Close Repository')
  await Git.closeRepository()
  await SourceControl.shouldHaveRepositoryCount(0)
}

export const run = async ({ Git, QuickPick, SourceControl }: TestContext): Promise<void> => {
  await Git.reopenClosedRepository('repository')
  await SourceControl.shouldHaveRepositoryCount(1)
  // the github extension registers its share provider after the first git status
  await QuickPick.waitForCommand('Git: Close Repository')
  await Git.closeRepository()
  await SourceControl.shouldHaveRepositoryCount(0)
}

export const teardown = async ({ Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([])
}
