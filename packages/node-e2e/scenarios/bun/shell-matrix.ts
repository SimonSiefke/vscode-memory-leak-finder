import { mkdir, writeFile } from 'node:fs/promises'
import { expectError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

const large = 'x'.repeat(100_000)
let $: any

export const load = async () => {
  ;({ $ } = Bun)
  await writeFile('shell.txt', large)
  await mkdir('shell-folder', { recursive: true })
  for (const name of ['a.txt', 'b.txt', 'c.js']) await writeFile(`shell-folder/${name}`, 'content\n')
}

const commands: Record<string, () => any> = {
  echo: () => $`echo hello`,
  'echo-variable': () => $`echo ${'hello world'} ${1} ${['a', 'b']}`,
  'echo-raw': () => $`echo ${{ raw: '$(echo a)' }}`,
  'external-command': () => $`uname -a`,
  pipe: () => $`echo hello | cat | cat`,
  'pipe-builtin': () => $`echo hello | cat`,
  'command-substitution': () => $`echo $(echo a) $(uname)`,
  subshell: () => $`(cd shell-folder; ls)`,
  'and-or': () => $`true && echo a || echo b; false || echo c`,
  'if-else': () => $`if true; then echo a; else echo b; fi`,
  glob: () => $`echo shell-folder/*.txt`,
  'glob-braces': () => $`echo shell-folder/{a,b}.txt`,
  assignment: () => $`FOO=bar && echo $FOO`,
  'env-prefix': () => $`FOO=bar printenv FOO`,
  ls: () => $`ls -la shell-folder`,
  'ls-recursive': () => $`ls -R shell-folder`,
  cat: () => $`cat shell.txt`,
  'mkdir-rm': () => $`mkdir -p shell-new/a/b && touch shell-new/a/b/c && rm -rf shell-new`,
  'cp-mv': () => $`cp shell.txt shell-copy.txt && mv shell-copy.txt shell-moved.txt && rm shell-moved.txt`,
  seq: () => $`seq 1 10`,
  'yes-head': () => $`yes | head -n 5`,
  basename: () => $`basename /a/b && dirname /a/b && pwd && which sh`,
  'redirect-output': () => $`echo hello > shell-output.txt`,
  'redirect-append': () => $`echo hello > shell-append.txt; echo hello >> shell-append.txt`,
  'redirect-input': () => $`cat < shell.txt`,
  'redirect-stderr': () => $`ls missing 2>&1`,
  'redirect-to-buffer': () => $`echo hello > ${Buffer.alloc(100)}`,
  'redirect-from-buffer': () => $`cat < ${Buffer.from(large)}`,
  'redirect-from-response': () => $`cat < ${new Response(large)}`,
  'redirect-from-blob': () => $`cat < ${new Blob([large])}`,
  'redirect-to-file': () => $`echo hello > ${Bun.file('shell-bun-file.txt')}`,
  'redirect-from-file': () => $`cat < ${Bun.file('shell.txt')}`,
  exit: () => $`exit 0`,
}
const failing: Record<string, () => any> = {
  'exit-code': () => $`exit 3`,
  'missing-command': () => $`missing-command`,
  'missing-file': () => $`cat missing.txt`,
  'missing-redirect': () => $`cat < missing.txt`,
  'failing-pipe': () => $`missing-command | cat | missing-command`,
  'glob-no-match': () => $`echo missing/*.txt`,
  'rm-missing': () => $`rm missing.txt`,
  'invalid-syntax': () => $`echo $(`,
  'unknown-option': () => $`ls --unknown-option`,
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
for (const [name, create] of Object.entries(commands)) {
  add(name, () => create().quiet().nothrow())
}
for (const [name, create] of Object.entries(failing)) {
  add(`${name}-throws`, () => expectError(() => create().quiet()))
  add(`${name}-nothrow`, async () => {
    try {
      await create().quiet().nothrow()
    } catch {}
  })
}
for (const method of ['text', 'json', 'arrayBuffer', 'blob']) add(`output-${method}`, () => $`echo 1`[method]())
add('output-lines', async () => {
  for await (const _ of $`seq 1 10`.lines());
})
add('output-lines-break', async () => {
  for await (const _ of $`seq 1 10`.lines()) break
})
add('options', () => $`echo $A`.env({ A: 'a' }).cwd('shell-folder').quiet())
add('not-started', () => void $`echo a`)
add('catch', () => $`exit 1`.quiet().catch(noop))
add('shell-instance', () => {
  const shell = new $.Shell()
  shell.nothrow()
  shell.cwd('shell-folder')
  shell.env({ A: 'a' })
  return shell`echo $A`.quiet()
})
add('escape-braces', () => {
  $.escape('a b $(c)')
  $.braces('a{b,c}{d,e}')
})
add('parallel', () => Promise.all(Array.from({ length: 5 }, () => $`echo a | cat`.quiet())))
