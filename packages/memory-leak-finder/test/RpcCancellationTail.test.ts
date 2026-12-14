import { expect, test } from '@jest/globals'
import { install } from '../src/parts/MeasureRpcCancellationTail/Tracker.ts'

test('times only local cancellations until a reply or disconnect, preserving existing loggers', async () => {
  let time = 0
  const received: string[] = []
  const logger = {
    logIncoming(...args: any[]) {
      received.push(args[3])
    },
    logOutgoing() {},
  }
  class Protocol {
    _logger: any = logger
    _remoteCall(req: number) {
      this._logger.logOutgoing(1, req, 0, 'request: Provider.run(', ['private payload'])
      return req
    }
    dispose() {}
  }
  const original = Protocol.prototype._remoteCall
  const a = new Protocol(),
    b = new Protocol()
  const tracker = await install(Protocol.prototype, () => time)
  try {
    expect(a._remoteCall(1)).toBe(1)
    b._remoteCall(1)
    a._remoteCall(2)
    a._logger.logIncoming(1, 2, 0, 'receiveReply:')
    a._logger.logOutgoing(1, 1, 0, 'cancel')
    b._logger.logOutgoing(1, 1, 0, 'cancel')
    a._logger.logIncoming(1, 1, 0, 'ack')
    a._logger.logIncoming(1, 1, 1, 'receiveReply:')
    time = 25
    tracker.checkpoint?.()
    expect(tracker.snapshot()).toMatchObject({ metrics: { pendingCanceled: 2, oldestMs: 25, completedWithoutCancel: 1 } })
    a._logger.logIncoming(1, 1, 0, 'receiveReplyErr:')
    time = 90
    b.dispose()
    expect(b._logger).toBe(logger)
    const result = tracker.snapshot()
    expect(result).toMatchObject({
      metrics: { pendingCanceled: 0, canceled: 2, errorsAfterCancel: 1, disconnected: 1 },
      samples: [2],
      rows: [
        { name: 'Provider.run', outcome: 'disconnected', durationMs: 90 },
        { outcome: 'error', durationMs: 25 },
      ],
    })
    expect(JSON.stringify(result)).not.toContain('private payload')
    expect(received).toContain('ack')
  } finally {
    tracker.dispose()
  }
  expect(a._logger).toBe(logger)
  expect(Protocol.prototype._remoteCall).toBe(original)
})
test('unavailable without the protocol methods', async () => {
  expect((await install({})).snapshot()).toMatchObject({ available: false })
})
