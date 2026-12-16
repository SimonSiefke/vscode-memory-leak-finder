import type { MessagePort } from 'node:worker_threads'
import { Writable } from 'node:stream'

export class PortStream extends Writable {
  port: MessagePort

  constructor(port: MessagePort) {
    super()
    this.port = port
  }

  _write(chunk: any, encoding: BufferEncoding, callback: (error?: Error | null) => void): void {
    this.port.postMessage(chunk)
    callback(null)
  }

  // Closing the port tells the reading side that the source output ended (e.g. the IDE exited),
  // so it can fail fast instead of waiting for output that will never arrive.
  _final(callback: (error?: Error | null) => void): void {
    this.port.close()
    callback(null)
  }

  _destroy(error: Error | null, callback: (error?: Error | null) => void): void {
    this.port.close()
    callback(error)
  }
}
