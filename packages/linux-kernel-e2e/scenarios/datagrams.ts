import assert from 'node:assert/strict'
import { createSocket, type Socket } from 'node:dgram'
import { once } from 'node:events'

export const datagrams = (family: 'udp4' | 'udp6') => {
  const host = family === 'udp4' ? '127.0.0.1' : '::1'
  const bind = async () => {
    const socket = createSocket(family)
    socket.bind(0, host)
    await once(socket, 'listening')
    return socket
  }
  const send = async (sender: Socket, receiver: Socket, data: string | string[], connected = false) => {
    const incoming = once(receiver, 'message')
    if (connected) sender.send(data)
    else sender.send(data, receiver.address().port, host)
    const [message, remote] = await incoming
    assert.equal(message.toString(), typeof data === 'string' ? data : data.join(''))
    assert.equal(remote.port, sender.address().port)
  }
  return {
    'bind-close': async () => {
      await using socket = await bind()
      assert.equal(socket.address().address, host)
    },
    roundtrip: async () => {
      await using first = await bind()
      await using second = await bind()
      await send(first, second, 'request')
      await send(second, first, 'reply')
    },
    connected: async () => {
      await using sender = await bind()
      await using receiver = await bind()
      sender.connect(receiver.address().port, host)
      await once(sender, 'connect')
      await send(sender, receiver, 'connected', true)
      sender.disconnect()
    },
    'gather-write': async () => {
      await using sender = await bind()
      await using receiver = await bind()
      await send(sender, receiver, ['first', 'second'])
    },
    empty: async () => {
      await using sender = await bind()
      await using receiver = await bind()
      await send(sender, receiver, '')
    },
  }
}
