import { resolveObjectURL } from 'node:buffer'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const url = URL.createObjectURL(new Blob(['hello']))
  await resolveObjectURL(url)!.text()
  URL.revokeObjectURL(url)
  await new Blob(['hello']).stream().cancel()
}
