const vscode = require('vscode')

exports.activate = (context) => {
  const controller = vscode.comments.createCommentController('comment-thread-delete', 'Comment Thread Delete')
  let thread
  context.subscriptions.push(
    controller,
    vscode.commands.registerCommand('comment-thread-delete.add', () => {
      const { document } = vscode.window.activeTextEditor
      thread = controller.createCommentThread(document.uri, new vscode.Range(0, 0, 0, 0), [
        { body: 'Please rename this variable', mode: vscode.CommentMode.Preview, author: { name: 'Reviewer' } },
      ])
      thread.collapsibleState = vscode.CommentThreadCollapsibleState.Expanded
    }),
    vscode.commands.registerCommand('comment-thread-delete.delete', () => {
      thread.dispose()
      thread = undefined
    }),
  )
}
