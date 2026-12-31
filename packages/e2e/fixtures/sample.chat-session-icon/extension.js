const vscode = require('vscode')

exports.activate = (context) => {
  const handler = async (_request, _context, stream) => {
    stream.markdown('done')
  }
  const participant = vscode.chat.createChatParticipant('image-icon', handler)
  const provider = {
    provideChatSessionContent: () => ({
      history: [],
      requestHandler: handler,
    }),
  }
  context.subscriptions.push(participant, vscode.chat.registerChatSessionContentProvider('image-icon', provider, participant))
  // sessions can only be opened when the content provider is registered
  void vscode.commands.executeCommand('setContext', 'chatSessionIcon.ready', true)
}
