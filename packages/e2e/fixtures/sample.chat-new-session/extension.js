const vscode = require('vscode')

exports.activate = (context) => {
  const handler = async (_request, _context, stream) => {
    stream.markdown('done')
  }
  const participant = vscode.chat.createChatParticipant('sample-agent', handler)
  const provider = {
    provideChatSessionContent: () => ({
      history: [],
      requestHandler: handler,
    }),
  }
  const controller = vscode.chat.createChatSessionItemController('sample-agent', async () => {})
  const items = [{ id: 'fast', name: 'Fast' }]
  // the options are used for new sessions
  controller.getChatSessionInputState = () =>
    controller.createChatSessionInputState([{ id: 'speed', name: 'Speed', items, selected: items[0] }])
  context.subscriptions.push(participant, controller, vscode.chat.registerChatSessionContentProvider('sample-agent', provider, participant))
  // sessions can only be opened when the content provider is registered
  void vscode.commands.executeCommand('setContext', 'chatNewSession.ready', true)
  // unlike the context key, the item is removed when the extension host restarts
  const item = vscode.window.createStatusBarItem('ready', vscode.StatusBarAlignment.Left)
  item.text = 'chat ready'
  item.show()
  context.subscriptions.push(item)
}
