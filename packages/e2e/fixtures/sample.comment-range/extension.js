const vscode = require('vscode')

exports.activate = (context) => {
  const controller = vscode.comments.createCommentController('comment-range', 'Comment Range')
  const addThread = (document) => {
    if (!document.fileName.endsWith('comments.txt')) {
      return
    }
    const comment = {
      author: { name: 'Sample Author' },
      body: 'sample comment',
      mode: vscode.CommentMode.Preview,
    }
    const thread = controller.createCommentThread(document.uri, new vscode.Range(0, 0, 1, 5), [comment])
    thread.collapsibleState = vscode.CommentThreadCollapsibleState.Expanded
    context.subscriptions.push(thread)
  }
  context.subscriptions.push(controller, vscode.workspace.onDidOpenTextDocument(addThread))
  for (const document of vscode.workspace.textDocuments) {
    addThread(document)
  }
}
