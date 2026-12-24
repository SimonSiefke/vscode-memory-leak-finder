import { fork } from 'node:child_process'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'

export const runtimes = ['node', 'bun']

export const setup = () => writeFile('child.cjs', 'process.on("message", (message) => process.send(message, () => process.disconnect()))')

export const run = async () => {
  const child = fork('./child.cjs', { execArgv: [], serialization: 'advanced' })
  child.send({ value: 1 })
  await once(child, 'message')
  await once(child, 'close')
}
