interface Closable {
  once(event: 'close', listener: () => void): unknown
}

// events.once() rejects when 'error' is emitted first. These scenarios expect an error before 'close'.
export const waitForClose = (emitter: Closable): Promise<void> => new Promise((resolve) => emitter.once('close', () => resolve()))
