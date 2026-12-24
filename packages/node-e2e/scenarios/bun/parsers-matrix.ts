import { expectError } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}

const longText = 'some longer text that is not inlined '.repeat(20)
const formats: Record<string, { valid: string; invalid: string }> = {
  TOML: { valid: `a = 1\nb = "${longText}"\n[c]\nd = [1, 2, 3]\n[[e]]\nf = 1\n`, invalid: `a = "${longText}"\nb = [` },
  YAML: { valid: `a: 1\nb: "${longText}"\nc: &x\n  - 1\n  - d: 2\ne: *x\nf: |\n  text\n  text\n`, invalid: `a: "${longText}"\nb: [1, 2` },
  XML: { valid: `<a id="1"><b>${longText}</b><b/><![CDATA[c]]></a>`, invalid: `<a><b>${longText}</a>` },
  JSON5: { valid: `{ a: 1, 'b': '${longText}', c: [1, 2,], /* c */ }`, invalid: `{ a: '${longText}', b: ` },
  JSONC: { valid: `{ "a": 1, "b": "${longText}", /* c */ "c": [1, 2,], }`, invalid: `{ "a": "${longText}", "b": ` },
  JSONL: { valid: `{"a":"${longText}"}\n{"a":2}\n`, invalid: `{"a":"${longText}"}\n{"a":` },
}
for (const [name, { invalid, valid }] of Object.entries(formats)) {
  const key = name.toLowerCase()
  add(`${key}-parse`, () => Bun[name].parse(valid))
  // JSONL returns the lines before the error.
  add(`${key}-parse-invalid`, async () => {
    try {
      Bun[name].parse(invalid)
    } catch {}
  })
  add(`${key}-parse-unicode`, () => Bun[name].parse(valid.replace('longer', 'längerer 日本語 🎉')))
  add(`${key}-stringify`, () => Bun[name].stringify?.(name === 'XML' ? { a: { b: longText } } : { a: { b: [1, longText, { c: 2 }] } }))
  add(`${key}-stringify-throwing-getter`, async () => {
    if (!Bun[name].stringify) return
    try {
      Bun[name].stringify({
        a: longText,
        get b() {
          throw new Error('expected')
        },
      })
    } catch {}
  })
}
add('jsonl-parse-chunk', () => Bun.JSONL.parseChunk('{"a":1}\n{"a":2}\n{"a"'))
add('jsonl-parse-chunk-bytes', () => Bun.JSONL.parseChunk(new TextEncoder().encode('{"a":1}\n{"a":')))
add('yaml-stringify-circular', () => {
  const a: any = { b: { c: 1 } }
  a.self = a
  try {
    Bun.YAML.stringify(a, null, 2)
  } catch {}
})

const markdown = `# Title\n\n${longText} **bold** [link](https://example.com)\n\n- a\n- b\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n\`\`\`js\ncode()\n\`\`\`\n`
add('markdown-html', () => Bun.markdown.html(markdown))
add('markdown-html-options', () => Bun.markdown.html(markdown, { tables: true, headings: { ids: true } }))
add('markdown-render', () =>
  Bun.markdown.render(markdown, { heading: (children: string) => `<h>${children}</h>`, strong: (children: string) => children }),
)
add('markdown-render-throws', () =>
  expectError(() =>
    Bun.markdown.render(markdown, {
      strong() {
        throw new Error('expected')
      },
    }),
  ),
)
add('markdown-react', () => Bun.markdown.react?.(markdown))
add('markdown-ansi', () => Bun.markdown.ansi?.(markdown))

const oldText = Array.from({ length: 50 }, (_, index) => `line ${index}`).join('\n') + '\n'
const newText = oldText.replace('line 10', 'changed 10').replace('line 30\n', '')
for (const method of ['lines', 'words', 'chars', 'hunks', 'createPatch']) add(`diff-${method}`, () => Bun.diff[method](oldText, newText))
add('diff-arrays', () => Bun.diff.arrays([{ a: 1 }, 2, 3], [2, 3, 4]))
add('diff-patch', () => {
  const patch = Bun.diff.createPatch(oldText, newText)
  Bun.diff.parsePatch(patch)
  Bun.diff.applyPatch(oldText, patch)
})
add('diff-patch-mismatch', () => expectError(() => Bun.diff.applyPatch('other\n', Bun.diff.createPatch(oldText, newText))))
add('diff-patch-invalid', () => expectError(() => Bun.diff.applyPatch(oldText, '@@ invalid @@\n')))

add('semver', () => {
  Bun.semver.satisfies('1.2.3-beta.1+build', '^1.0.0 || >=2.0.0-alpha.1 <3')
  Bun.semver.order('1.0.0-alpha.long.prerelease', '1.0.0')
})
add('semver-invalid', () => {
  try {
    Bun.semver.satisfies('invalid', 'also invalid')
    Bun.semver.order('invalid', '1.0.0')
  } catch {}
})
add('color', () => {
  for (const format of ['css', 'hex', 'rgb', 'ansi', '{rgba}', '[rgba]', 'number']) Bun.color('hsl(120 50% 50%)', format)
  Bun.color('invalid', 'css')
})
add('escape-html', () => Bun.escapeHTML(`<a href="b">${longText}&</a>`))
add('string-width', () => Bun.stringWidth(`\u001b[31m${longText}日本語🎉\u001b[0m`))
add('strip-ansi', () => Bun.stripANSI(`\u001b[31m${longText}\u001b[0m`))
add('wrap-ansi', () => Bun.wrapAnsi(`\u001b[31m${longText}\u001b[0m`, 20, { hard: true }))
add('slice-ansi', () => Bun.sliceAnsi(`\u001b[31m${longText}\u001b[0m`, 5, 50))
add('cookie', () => {
  const cookie = new Bun.Cookie('name', longText, { domain: 'example.com', path: '/', expires: new Date(), sameSite: 'lax' })
  cookie.serialize()
  cookie.toJSON()
  Bun.Cookie.parse(`name=${longText}; Path=/; HttpOnly`)
})
add('cookie-map', () => {
  const cookies = new Bun.CookieMap(`a=b; c=${longText}`)
  cookies.set('d', longText)
  cookies.delete('a')
  cookies.toSetCookieHeaders()
  for (const _ of cookies);
})
add('cookie-invalid', () => expectError(() => new Bun.Cookie('invalid name;', 'a\n')))
add('inspect', () => {
  Bun.inspect({ a: new Map([[1, { b: new Set([1]) }]]), c: longText, d: new Error('a') }, { depth: 5, colors: true })
  Bun.inspect.table([{ a: 1, b: 2 }])
})
add('inspect-throwing-getter', () => {
  try {
    Bun.inspect({
      [Bun.inspect.custom]() {
        throw new Error('expected')
      },
    })
  } catch {}
})
add('deep-equals', () => {
  Bun.deepEquals({ a: [1, new Map([[1, 2]])] }, { a: [1, new Map([[1, 2]])] }, true)
  Bun.deepMatch({ a: 1 }, { a: 1, b: 2 })
})
add('cron-parse', () => Bun.cron.parse('*/5 9-17 * * MON-FRI', Date.now(), { tz: 'America/New_York' }))
add('cron-parse-invalid', () => expectError(() => Bun.cron.parse('invalid expression')))
add('uuid', () => {
  Bun.randomUUIDv7()
  Bun.randomUUIDv5('name', 'dns')
})
