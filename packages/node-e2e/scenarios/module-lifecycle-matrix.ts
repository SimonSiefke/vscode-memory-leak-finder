import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { resolve } from 'node:path'
import vm from 'node:vm'
import type { Scenarios } from '../src/types.ts'

class Payload {}
const require = createRequire(resolve('host.cjs'))
const fixture = (name: string, source: string) => writeFileSync(name + '.cjs', source)
const parent = (name: string, child: string) => {
  fixture(name, `module.exports = { load: () => require('./${child}.cjs'), children: module.children }`)
  return require('./' + name + '.cjs') as { load: () => unknown; children: NodeJS.Module[] }
}
const evict = (name: string, ...parents: ReturnType<typeof parent>[]) => {
  const file = resolve(name + '.cjs')
  const child = require.cache[file]!
  delete require.cache[file]
  for (const owner of parents) {
    const index = owner.children.indexOf(child)
    assert(index >= 0)
    owner.children.splice(index, 1)
  }
}
let left: ReturnType<typeof parent>
let right: ReturnType<typeof parent>
let cycle: ReturnType<typeof parent>
let plugin: ReturnType<typeof parent>
let fallback: ReturnType<typeof parent>

const skip = () => (vm.SourceTextModule ? undefined : 'needs --experimental-vm-modules')
const needsLink = () =>
  typeof vm.SourceTextModule?.prototype.linkRequests === 'function' ? undefined : 'needs vm.SourceTextModule.linkRequests'
const source = (identifier: string, code: string) => new vm.SourceTextModule(code, { identifier })
let synthetic: vm.SyntheticModule
let importer: vm.SourceTextModule

export const scenarios: Scenarios = {
  'cjs-two-parents': {
    setup() {
      fixture('child', 'module.exports = {}')
      left = parent('left', 'child')
      right = parent('right', 'child')
    },
    run() {
      assert.equal(left.load(), right.load())
      evict('child', left, right)
    },
  },
  'cjs-cycle-eviction': {
    setup() {
      fixture('cycle-a', "require('./cycle-b.cjs')")
      fixture('cycle-b', "require('./cycle-a.cjs')")
      cycle = parent('cycle', 'cycle-a')
    },
    run() {
      cycle.load()
      evict('cycle-a', cycle)
      evict('cycle-b')
    },
  },
  'cjs-throw-after-child': {
    setup() {
      fixture('helper', 'module.exports = {}')
      fixture('plugin', "require('./helper.cjs'); throw new Error('plugin failed')")
      plugin = parent('host-plugin', 'plugin')
    },
    run() {
      assert.throws(plugin.load, /plugin failed/)
    },
  },
  'cjs-hook-middle-removal': {
    setup() {
      fixture('hooked', '')
    },
    run() {
      const calls: number[] = []
      const hooks = [1, 2, 3].map((id) => {
        const payload = new Payload()
        return registerHooks({
          resolve(name, context, next) {
            assert(payload)
            calls.push(id)
            return next(name, context)
          },
        })
      })
      hooks[1].deregister()
      try {
        require.resolve('./hooked.cjs')
        assert.deepEqual(calls, [3, 1])
      } finally {
        hooks[2].deregister()
        hooks[0].deregister()
      }
    },
  },
  'cjs-load-hook-fallback': {
    setup() {
      fixture('fallback', 'module.exports = 42')
      fallback = parent('host-fallback', 'fallback')
    },
    run() {
      const hook = registerHooks({
        load(url, context, next) {
          next(url, context)
          throw new Error('rejected source')
        },
      })
      try {
        assert.throws(fallback.load, /rejected source/)
      } finally {
        hook.deregister()
      }
      assert.equal(fallback.load(), 42)
      evict('fallback', fallback)
    },
  },
  'vm-diamond-graph': {
    skip: needsLink,
    async run() {
      let evaluations = 0
      const context = vm.createContext({
        record() {
          evaluations++
        },
      })
      const leaf = new vm.SourceTextModule('record()', { context, identifier: 'leaf' })
      const branches = ['left', 'right'].map((identifier) => new vm.SourceTextModule('import "leaf"', { identifier, context }))
      const root = new vm.SourceTextModule('import "left";import "right"', { context, identifier: 'root' })
      leaf.linkRequests([])
      for (const branch of branches) branch.linkRequests([leaf])
      root.linkRequests(branches)
      root.instantiate()
      await root.evaluate()
      assert.equal(evaluations, 1)
    },
  },
  'vm-missing-export': {
    skip: needsLink,
    run() {
      const dependency = source('dependency', 'export const a=1')
      const root = source('root', 'import {missing} from "dependency"')
      dependency.linkRequests([])
      root.linkRequests([dependency])
      assert.throws(() => root.instantiate(), SyntaxError)
    },
  },
  'vm-async-dependency-reject': {
    skip,
    async run() {
      const dependency = source('shared', 'await Promise.reject(new Error("shared failure"))')
      const roots = ['a', 'b'].map((id) => source(id, 'import "shared"'))
      for (const root of roots) await root.link(() => dependency)
      await Promise.all(roots.map((root) => assert.rejects(root.evaluate(), /shared failure/)))
    },
  },
  'vm-import-meta-throws': {
    skip,
    async run() {
      const module = new vm.SourceTextModule('import.meta', {
        identifier: 'meta',
        initializeImportMeta(meta) {
          Object.assign(meta, { payload: new Payload() })
          throw new Error('meta failed')
        },
      })
      await module.link(() => assert.fail())
      await assert.rejects(module.evaluate(), /meta failed/)
    },
  },
  'vm-synthetic-export-replace': {
    skip,
    async setup() {
      synthetic = new vm.SyntheticModule(['value'], () => {})
      importer = source('importer', 'export { value } from "synthetic"')
      await importer.link(() => synthetic)
      await importer.evaluate()
    },
    run() {
      const payload = new Payload()
      synthetic.setExport('value', payload)
      assert.equal(Reflect.get(importer.namespace, 'value'), payload)
    },
  },
}
