import { mkdirSync } from 'node:fs'
import { glob, open, opendir, writeFile } from 'node:fs/promises'

export const runtimes = ['node', 'bun']

export const setup = async () => {
  mkdirSync('dir')
  await writeFile('dir/file.txt', 'one\ntwo\nthree\n')
}

export const run = async () => {
  const lines = await open('dir/file.txt')
  for await (const _ of lines.readLines()) break
  await lines.close()
  const web = await open('dir/file.txt')
  for await (const _ of web.readableWebStream());
  await web.close()
  for await (const _ of await opendir('dir'));
  for await (const _ of glob('dir/*'));
}
