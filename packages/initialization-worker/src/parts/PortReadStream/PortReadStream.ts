import type { MessagePort } from 'node:worker_threads'
import { Readable } from 'node:stream'

export class PortReadStream extends Readable {
  port: MessagePort
  private ended = false

  constructor(port: MessagePort) {
    super({ objectMode: true })
    this.port = port
    const decoder = new TextDecoder('utf-8')

    this.port.on('message', (message) => {
      const decoded = decoder.decode(message)
      this.handleMessage(decoded)
    })
    // The writing side closes the port when the IDE output ends. Messages queued before the close
    // are delivered first, so ending here keeps all output and lets waiters fail fast.
    this.port.on('close', () => {
      if (this.ended) {
        return
      }
      this.ended = true
      this.push(null)
    })
    this.port.start()
  }

  _read(size: number): void {}

  handleMessage(message: string): void {
    if (this.ended || this.destroyed) {
      return
    }
    this.push(message)
  }
}
