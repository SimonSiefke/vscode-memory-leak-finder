const vscode = require('vscode')

exports.activate = (context) => {
  const provider = {
    // a session in which nothing is said
    provideSpeechToTextSession: (token) => {
      const emitter = new vscode.EventEmitter()
      const timeout = setTimeout(() => emitter.fire({ status: vscode.SpeechToTextStatus.Started }), 0)
      token.onCancellationRequested(() => {
        clearTimeout(timeout)
        emitter.fire({ status: vscode.SpeechToTextStatus.Stopped })
        emitter.dispose()
      })
      return { onDidChange: emitter.event }
    },
    provideTextToSpeechSession: () => undefined,
    provideKeywordRecognitionSession: () => undefined,
  }
  context.subscriptions.push(vscode.speech.registerSpeechProvider('speech-provider-sample', provider))
}
