import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Scenario } from '../../src/types.ts'

// TypeScript 7 is the native compiler. 6.x is the newest version with the JavaScript language service and watch API.
export const packages = { typescript: '6.0.3' }
let ts: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ts = (await importPackage('typescript')).default
}

let counter = 0
const libName = '/lib.d.ts'
const lib = `interface Array<T> { length: number; [n: number]: T; map<U>(f: (value: T) => U): U[] }
interface Boolean {} interface CallableFunction {} interface Function {} interface IArguments {} interface NewableFunction {}
interface Number { toFixed(): string } interface Object {} interface RegExp {} interface String { length: number; trim(): string }
interface Promise<T> { then(f: (value: T) => void): void } declare var Promise: any; declare function require(name: string): any`
const main = `import { add, Item } from './b'
/** Main class */
export class Main<T extends Item> {
  private items: T[] = []
  sum(factor: number) { return add(this.items.length, factor).toFixed() }
}
export function unusedParts(a: number, b: string) { const unused = 1; return b.trim() }
export const value = unusedParts(1, 'x')
`
const other = `export interface Item { name: string }
export const add = (a: number, b: number): number => a + b
`
const options = () => ({
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.CommonJS,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  strict: true,
  noUnusedLocals: true,
  declaration: true,
  sourceMap: true,
  types: [],
  ignoreDeprecations: '6.0',
})

interface MemoryFile {
  text: string
  version: number
}

const createHost = (extra: object = {}) => {
  const files = new Map<string, MemoryFile>([
    [libName, { text: lib, version: 1 }],
    ['/a.ts', { text: main, version: 1 }],
    ['/b.ts', { text: other, version: 1 }],
  ])
  const host = {
    files,
    set(name: string, text: string) {
      files.set(name, { text, version: (files.get(name)?.version ?? 0) + 1 })
    },
    getCompilationSettings: options,
    getScriptFileNames: () => [...files.keys()].filter((name) => name !== libName),
    getScriptVersion: (name: string) => String(files.get(name)?.version ?? 0),
    getScriptSnapshot: (name: string) => (files.has(name) ? ts.ScriptSnapshot.fromString(files.get(name)!.text) : undefined),
    getCurrentDirectory: () => '/',
    getDefaultLibFileName: () => libName,
    fileExists: (name: string) => files.has(name),
    readFile: (name: string) => files.get(name)?.text,
    directoryExists: () => true,
    getDirectories: () => [],
    useCaseSensitiveFileNames: () => true,
    ...extra,
  }
  return host
}

const diagnose = (service: any) => {
  service.getSyntacticDiagnostics('/a.ts')
  return service.getSemanticDiagnostics('/a.ts').length
}

const queries: Record<string, (service: any) => unknown> = {
  diagnostics: (service) => [diagnose(service), service.getSuggestionDiagnostics('/a.ts'), service.getCompilerOptionsDiagnostics()],
  completions: (service) =>
    service.getCompletionsAtPosition('/a.ts', main.indexOf('items.length') + 6, { includeCompletionsForModuleExports: true }),
  'completion-details': (service) =>
    service.getCompletionEntryDetails('/a.ts', main.indexOf('items.length') + 6, 'length', {}, undefined, {}, undefined),
  hover: (service) => service.getQuickInfoAtPosition('/a.ts', main.indexOf('add(') + 1),
  signature: (service) => service.getSignatureHelpItems('/a.ts', main.indexOf('add(') + 4, {}),
  definition: (service) => [
    service.getDefinitionAndBoundSpan('/a.ts', main.indexOf('add(')),
    service.getTypeDefinitionAtPosition('/a.ts', main.indexOf('add(')),
    service.getImplementationAtPosition('/a.ts', main.indexOf('add(')),
  ],
  references: (service) => [
    service.findReferences('/a.ts', main.indexOf('add(')),
    service.getDocumentHighlights('/a.ts', main.indexOf('add('), ['/a.ts', '/b.ts']),
  ],
  rename: (service) => service.findRenameLocations('/a.ts', main.indexOf('unusedParts'), false, false, {}),
  symbols: (service) => [
    service.getNavigateToItems('Main'),
    service.getNavigationTree('/a.ts'),
    service.getOutliningSpans('/a.ts'),
    service.getEncodedSemanticClassifications('/a.ts', { start: 0, length: main.length }, '2020'),
  ],
  refactor: (service) => {
    const range = { pos: main.indexOf('const unused'), end: main.indexOf('const unused') + 16 }
    const refactors = service.getApplicableRefactors('/a.ts', range, {})
    return service.getEditsForRefactor('/a.ts', {}, range, refactors[0].name, refactors[0].actions[0].name, {})
  },
  'code-fix': (service) => {
    const [diagnostic] = service.getSemanticDiagnostics('/a.ts')
    service.getCodeFixesAtPosition('/a.ts', diagnostic.start, diagnostic.start + diagnostic.length, [diagnostic.code], {}, {})
    return service.getCombinedCodeFix({ type: 'file', fileName: '/a.ts' }, 'unusedIdentifier_delete', {}, {})
  },
  'organize-imports': (service) => service.organizeImports({ type: 'file', fileName: '/a.ts' }, {}, {}),
  format: (service) => service.getFormattingEditsForDocument('/a.ts', ts.getDefaultFormatCodeSettings()),
  emit: (service) => [service.getEmitOutput('/a.ts'), service.getEmitOutput('/a.ts', true)],
  hierarchy: (service) => [
    service.prepareCallHierarchy('/a.ts', main.indexOf('unusedParts')),
    service.provideCallHierarchyIncomingCalls('/a.ts', main.indexOf('unusedParts')),
    service.provideCallHierarchyOutgoingCalls('/a.ts', main.indexOf('sum(')),
  ],
  'inlay-hints': (service) =>
    service.provideInlayHints('/a.ts', { start: 0, length: main.length }, { includeInlayParameterNameHints: 'all' }),
  'file-rename': (service) => service.getEditsForFileRename('/b.ts', '/c.ts', {}, {}),
}

const edits: Record<string, (host: ReturnType<typeof createHost>) => void> = {
  edit: (host) => host.set('/a.ts', `${main}// ${++counter}`),
  'edit-dependency': (host) => host.set('/b.ts', `${other}export const added${++counter} = ${counter}`),
  'syntax-error': (host) => host.set('/a.ts', counter++ % 2 ? main : `${main}\nexport class {`),
  'type-error': (host) => host.set('/a.ts', counter++ % 2 ? main : `${main}\nconst wrong: string = 1`),
  'missing-import': (host) => host.set('/a.ts', `${main}\nimport './missing${++counter}'`),
  'global-augmentation': (host) => host.set('/a.ts', `${main}\ndeclare global { interface Number { extra${++counter}: string } }`),
}

export const scenarios: Record<string, Scenario> = {}

for (const [name, query] of Object.entries(queries)) {
  let host: ReturnType<typeof createHost>
  let service: any
  scenarios[`service-query-${name}`] = {
    setup() {
      host = createHost()
      service = ts.createLanguageService(host, ts.createDocumentRegistry())
    },
    run() {
      host.set('/a.ts', main)
      query(service)
    },
    teardown: () => service.dispose(),
  }
}

for (const [name, edit] of Object.entries(edits)) {
  let host: ReturnType<typeof createHost>
  let service: any
  scenarios[`service-${name}`] = {
    setup() {
      host = createHost()
      service = ts.createLanguageService(host, ts.createDocumentRegistry())
    },
    run() {
      edit(host)
      diagnose(service)
    },
    teardown: () => service.dispose(),
  }
}

let registry: any
const sharedRegistry = (run: () => void): Scenario => ({
  setup() {
    registry = ts.createDocumentRegistry()
  },
  run,
})

scenarios['service-add-remove-file'] = sharedRegistry(() => {
  const host = createHost()
  const service = ts.createLanguageService(host, registry)
  diagnose(service)
  host.files.set('/new.ts', { text: 'export const x = 1', version: 1 })
  service.getSemanticDiagnostics('/new.ts')
  host.files.delete('/new.ts')
  diagnose(service)
  service.dispose()
})
scenarios['service-create-dispose'] = sharedRegistry(() => {
  const service = ts.createLanguageService(createHost(), registry)
  diagnose(service)
  service.dispose()
})
scenarios['service-create-dispose-own-registry'] = {
  run() {
    const service = ts.createLanguageService(createHost(), ts.createDocumentRegistry())
    diagnose(service)
    service.dispose()
  },
}
scenarios['service-dispose-unused'] = sharedRegistry(() => ts.createLanguageService(createHost(), registry).dispose())
scenarios['service-dispose-after-edits'] = sharedRegistry(() => {
  const host = createHost()
  const service = ts.createLanguageService(host, registry)
  for (const edit of Object.values(edits)) {
    edit(host)
    diagnose(service)
  }
  service.dispose()
})
scenarios['service-cleanup-semantic-cache'] = sharedRegistry(() => {
  const service = ts.createLanguageService(createHost(), registry)
  diagnose(service)
  service.cleanupSemanticCache()
  service.dispose()
})
scenarios['service-change-options'] = sharedRegistry(() => {
  let strict = true
  const service = ts.createLanguageService(createHost({ getCompilationSettings: () => ({ ...options(), strict }) }), registry)
  diagnose(service)
  strict = false
  diagnose(service)
  service.dispose()
})
scenarios['service-change-registry-key'] = sharedRegistry(() => {
  let target = ts.ScriptTarget.ES2022
  const service = ts.createLanguageService(createHost({ getCompilationSettings: () => ({ ...options(), target }) }), registry)
  diagnose(service)
  target = ts.ScriptTarget.ES2020
  diagnose(service)
  service.dispose()
})
scenarios['service-cancelled'] = sharedRegistry(() => {
  let cancelled = false
  const host = createHost({ getCancellationToken: () => ({ isCancellationRequested: () => cancelled }) })
  const service = ts.createLanguageService(host, registry)
  service.getProgram()
  cancelled = true
  try {
    service.getSemanticDiagnostics('/a.ts')
  } catch (error) {
    if (!(error instanceof ts.OperationCanceledException)) throw error
  }
  cancelled = false
  service.dispose()
})
scenarios['service-host-throws'] = sharedRegistry(() => {
  const host = createHost()
  const service = ts.createLanguageService(host, registry)
  diagnose(service)
  const { getScriptSnapshot } = host
  host.set('/a.ts', 'export {}')
  host.getScriptSnapshot = () => {
    throw new Error('Expected')
  }
  try {
    service.getProgram()
    throw new Error('Expected the host error')
  } catch (error: any) {
    if (error.message !== 'Expected') throw error
  }
  host.getScriptSnapshot = getScriptSnapshot
  service.dispose()
})
scenarios['service-two-share-registry'] = {
  ...sharedRegistry(() => {
    const service = ts.createLanguageService(createHost(), registry)
    diagnose(service)
    service.dispose()
  }),
}
{
  let longLived: any
  const base = scenarios['service-two-share-registry']
  scenarios['service-two-share-registry'] = {
    setup() {
      base.setup!()
      longLived = ts.createLanguageService(createHost(), registry)
      diagnose(longLived)
    },
    run: base.run,
    teardown: () => longLived.dispose(),
  }
}
for (const kind of ['syntactic', 'partial-semantic']) {
  scenarios[`service-mode-${kind}`] = sharedRegistry(() => {
    const mode = kind === 'syntactic' ? ts.LanguageServiceMode.Syntactic : ts.LanguageServiceMode.PartialSemantic
    const service = ts.createLanguageService(createHost(), registry, mode)
    service.getNavigationTree('/a.ts')
    service.getOutliningSpans('/a.ts')
    service.dispose()
  })
}
scenarios['registry-acquire-release'] = sharedRegistry(() => {
  const snapshot = ts.ScriptSnapshot.fromString(main)
  registry.acquireDocument('/x.ts', options(), snapshot, '1', ts.ScriptKind.TS)
  registry.updateDocument('/x.ts', options(), ts.ScriptSnapshot.fromString(`${main} `), '2', ts.ScriptKind.TS)
  registry.releaseDocument('/x.ts', options(), ts.ScriptKind.TS)
})

const write = (path: string, text: string) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

const tsconfig = JSON.stringify({
  compilerOptions: {
    target: 'es2022',
    module: 'commonjs',
    ignoreDeprecations: '6.0',
    noLib: true,
    outDir: 'dist',
    types: [],
    rootDir: '.',
  },
  include: ['*.ts'],
})

const createProject = (name: string) => {
  const folder = resolve(`typescript-${name}`)
  write(join(folder, 'tsconfig.json'), tsconfig)
  write(join(folder, 'lib.d.ts'), lib)
  write(join(folder, 'a.ts'), main)
  write(join(folder, 'b.ts'), other)
  return folder
}

// Runs the timers of the watcher at once, so that no real delays are needed. File changes are delivered directly.
const createSystem = () => {
  const watchers = new Map<string, Set<any>>()
  const timers = new Map<number, () => void>()
  let ids = 0
  const watch = (path: string, callback: any) => {
    const set = watchers.get(path) ?? new Set()
    watchers.set(path, set.add(callback))
    return {
      close() {
        set.delete(callback)
        if (!set.size) watchers.delete(path)
      },
    }
  }
  return {
    ...ts.sys,
    write() {},
    clearScreen: undefined,
    watchFile: (path: string, callback: any) => watch(path, callback),
    watchDirectory: (path: string, callback: any) => watch(path, callback),
    setTimeout(callback: any, _: number, ...args: any[]) {
      timers.set(++ids, () => callback(...args))
      return ids
    },
    clearTimeout: (id: number) => timers.delete(id),
    notify(path: string, kind: number) {
      for (const callback of [...(watchers.get(path) ?? [])]) callback(path, kind)
      for (const callback of [...(watchers.get(join(path, '..')) ?? [])]) callback(path)
      while (timers.size) {
        const [[id, timer]] = timers
        timers.delete(id)
        timer()
      }
    },
    watcherCount: () => watchers.size,
  }
}

const builders: Record<string, () => any> = {
  'emit-builder': () => ts.createEmitAndSemanticDiagnosticsBuilderProgram,
  'semantic-builder': () => ts.createSemanticDiagnosticsBuilderProgram,
  abstract: () => ts.createAbstractBuilder,
}

const silent = () => {}

const watchProject = (system: any, folder: string, builder: any) =>
  ts.createWatchProgram(ts.createWatchCompilerHost(join(folder, 'tsconfig.json'), {}, system, builder, silent, silent))

for (const [name, getBuilder] of Object.entries(builders)) {
  scenarios[`watch-${name}-create-close`] = {
    setup() {
      createProject(name)
    },
    run() {
      const system = createSystem()
      watchProject(system, resolve(`typescript-${name}`), getBuilder()).close()
      if (system.watcherCount()) throw new Error(`${system.watcherCount()} watchers are left`)
    },
  }
  const operations: Record<string, (system: any, folder: string) => void> = {
    change: (system, folder) => {
      write(join(folder, 'a.ts'), `${main}// ${++counter}`)
      system.notify(join(folder, 'a.ts'), ts.FileWatcherEventKind.Changed)
    },
    'change-error-recover': (system, folder) => {
      write(join(folder, 'b.ts'), 'export const add = (')
      system.notify(join(folder, 'b.ts'), ts.FileWatcherEventKind.Changed)
      write(join(folder, 'b.ts'), other)
      system.notify(join(folder, 'b.ts'), ts.FileWatcherEventKind.Changed)
    },
    'add-remove-file': (system, folder) => {
      const path = join(folder, `new-${++counter}.ts`)
      write(path, 'import "./a"; export const x = 1')
      system.notify(path, ts.FileWatcherEventKind.Created)
      rmSync(path)
      system.notify(path, ts.FileWatcherEventKind.Deleted)
    },
    'missing-import': (system, folder) => {
      write(join(folder, 'a.ts'), `${main}\nimport './missing/${++counter}'`)
      system.notify(join(folder, 'a.ts'), ts.FileWatcherEventKind.Changed)
    },
    'config-change': (system, folder) => {
      write(join(folder, 'tsconfig.json'), counter++ % 2 ? tsconfig : tsconfig.replace('"noLib"', '"strict":true,"noLib"'))
      system.notify(join(folder, 'tsconfig.json'), ts.FileWatcherEventKind.Changed)
    },
  }
  for (const [operation, run] of Object.entries(operations)) {
    let system: any
    let program: any
    let folder: string
    scenarios[`watch-${name}-${operation}`] = {
      setup() {
        folder = createProject(`${name}-${operation}`)
        system = createSystem()
        program = watchProject(system, folder, getBuilder())
        program.getProgram()
      },
      run() {
        run(system, folder)
        program.getProgram()
      },
      teardown: () => program.close(),
    }
  }
}

scenarios['watch-real-file-system'] = {
  setup() {
    createProject('real')
  },
  async run() {
    const folder = resolve('typescript-real')
    const rebuilt = Promise.withResolvers<void>()
    let programs = 0
    const host = ts.createWatchCompilerHost(join(folder, 'tsconfig.json'), {}, ts.sys, ts.createAbstractBuilder, silent, silent)
    const { afterProgramCreate } = host
    host.afterProgramCreate = (program: any) => {
      afterProgramCreate(program)
      if (++programs === 2) rebuilt.resolve()
    }
    const program = ts.createWatchProgram(host)
    write(join(folder, 'a.ts'), `${main}// ${++counter}`)
    await rebuilt.promise
    program.close()
  },
}

const createReferences = (name: string) => {
  const folder = resolve(`typescript-${name}`)
  const config = (references: object[]) =>
    JSON.stringify({
      compilerOptions: {
        composite: true,
        noLib: true,
        types: [],
        rootDir: '.',
        outDir: 'dist',
        module: 'commonjs',
        ignoreDeprecations: '6.0',
      },
      files: ['index.ts'],
      references,
    })
  write(join(folder, 'core/tsconfig.json'), config([]))
  write(join(folder, 'core/index.ts'), `/// <reference path="./globals.d.ts" />\nexport const core = 1`)
  write(join(folder, 'core/globals.d.ts'), lib)
  write(join(folder, 'app/tsconfig.json'), config([{ path: '../core' }]))
  write(join(folder, 'app/index.ts'), `import { core } from '../core'\nexport const app = core`)
  return folder
}

const solutionHost = (system: any) =>
  ts.createSolutionBuilderHost(system, ts.createEmitAndSemanticDiagnosticsBuilderProgram, silent, silent, silent)

scenarios['solution-build-clean'] = {
  setup() {
    createReferences('solution')
  },
  run() {
    const builder = ts.createSolutionBuilder(solutionHost(createSystem()), [resolve('typescript-solution/app')], { force: true })
    builder.build()
    builder.clean()
  },
}
{
  let builder: any
  scenarios['solution-reuse'] = {
    setup() {
      builder = ts.createSolutionBuilder(solutionHost(createSystem()), [join(createReferences('solution-reuse'), 'app')], {})
      builder.build()
    },
    run() {
      write(resolve('typescript-solution-reuse/core/index.ts'), `/// <reference path="./globals.d.ts" />\nexport const core = ${++counter}`)
      builder.close?.()
      builder.invalidateProject?.(resolve('typescript-solution-reuse/core/tsconfig.json').toLowerCase())
      builder.build()
    },
  }
  let system: any
  let folder: string
  scenarios['solution-watch-change'] = {
    setup() {
      folder = createReferences('solution-watch')
      system = createSystem()
      const host = ts.createSolutionBuilderWithWatchHost(system, ts.createEmitAndSemanticDiagnosticsBuilderProgram, silent, silent, silent)
      builder = ts.createSolutionBuilderWithWatch(host, [join(folder, 'app')], {})
      builder.build()
    },
    run() {
      const path = join(folder, 'core/index.ts')
      write(path, `/// <reference path="./globals.d.ts" />\nexport const core = ${++counter}`)
      system.notify(path, ts.FileWatcherEventKind.Changed)
    },
    teardown: () => builder.close(),
  }
}
scenarios['solution-watch-create-close'] = {
  setup() {
    createReferences('solution-close')
  },
  run() {
    const system = createSystem()
    const host = ts.createSolutionBuilderWithWatchHost(system, ts.createEmitAndSemanticDiagnosticsBuilderProgram, silent, silent, silent)
    const builder = ts.createSolutionBuilderWithWatch(host, [resolve('typescript-solution-close/app')], {})
    builder.build()
    builder.close()
    if (system.watcherCount()) throw new Error(`${system.watcherCount()} watchers are left`)
  },
}

const createMemoryCompilerHost = () => {
  const { files } = createHost()
  return {
    getSourceFile: (name: string, target: any) => (files.has(name) ? ts.createSourceFile(name, files.get(name)!.text, target) : undefined),
    getDefaultLibFileName: () => libName,
    writeFile() {},
    getCurrentDirectory: () => '/',
    getCanonicalFileName: (name: string) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (name: string) => files.has(name),
    readFile: (name: string) => files.get(name)?.text,
  }
}

const compile = (oldProgram?: any) => {
  const program = ts.createProgram(['/a.ts'], options(), createMemoryCompilerHost(), oldProgram)
  ts.getPreEmitDiagnostics(program)
  program.emit()
  return program
}

scenarios['program'] = { run: () => void compile() }
{
  let previous: any
  scenarios['program-old-program'] = {
    run() {
      previous = compile(previous)
    },
  }
  scenarios['program-incremental'] = {
    run() {
      previous = ts.createEmitAndSemanticDiagnosticsBuilderProgram(['/a.ts'], options(), {
        ...createMemoryCompilerHost(),
        getSourceFile(name: string, target: any) {
          const { files } = createHost()
          if (!files.has(name)) return
          const file = ts.createSourceFile(name, files.get(name)!.text, target)
          file.version = name === '/a.ts' ? String(++counter) : '1'
          return file
        },
        createHash: ts.sys.createHash,
      })
      previous.emit()
    },
  }
}
scenarios['program-transformers'] = {
  run() {
    const visitor = (context: any) => (file: any) => {
      const visit = (node: any): any =>
        ts.isIdentifier(node) && node.text === 'unused' ? context.factory.createIdentifier('used') : ts.visitEachChild(node, visit, context)
      return ts.visitNode(file, visit)
    }
    const program = ts.createProgram(['/a.ts'], options(), createMemoryCompilerHost())
    program.emit(undefined, undefined, undefined, false, { before: [visitor], after: [visitor] })
  },
}
scenarios['program-cancelled'] = {
  run() {
    const program = ts.createProgram(['/a.ts'], options(), createMemoryCompilerHost())
    try {
      program.getSemanticDiagnostics(undefined, {
        isCancellationRequested: () => true,
        throwIfCancellationRequested() {
          throw new ts.OperationCanceledException()
        },
      })
      throw new Error('Expected the operation to be cancelled')
    } catch (error) {
      if (!(error instanceof ts.OperationCanceledException)) throw error
    }
  },
}
scenarios['transpile-module'] = {
  run() {
    ts.transpileModule(`${main}// ${++counter}`, { compilerOptions: options(), fileName: 'x.ts', reportDiagnostics: true })
  },
}
scenarios['transpile-module-different-options'] = {
  run() {
    ts.transpileModule(main, { compilerOptions: { ...options(), jsxFactory: `h${++counter}` }, fileName: `x${counter}.tsx` })
  },
}
scenarios['transpile-declaration'] = {
  run() {
    ts.transpileDeclaration('export const x: number = 1', { compilerOptions: { ...options(), isolatedDeclarations: true } })
  },
}
scenarios['transform-print'] = {
  run() {
    const file = ts.createSourceFile('x.ts', main, ts.ScriptTarget.ES2022, true)
    const result = ts.transform(file, [(context: any) => (node: any) => ts.visitEachChild(node, (child: any) => child, context)])
    ts.createPrinter().printFile(result.transformed[0])
    result.dispose()
  },
}
scenarios['parse-config'] = {
  setup() {
    createProject('config')
  },
  run() {
    const path = resolve('typescript-config/tsconfig.json')
    ts.parseJsonConfigFileContent(ts.readConfigFile(path, ts.sys.readFile).config, ts.sys, join(path, '..'))
    ts.getParsedCommandLineOfConfigFile(path, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: silent })
  },
}
{
  let cache: any
  scenarios['module-resolution-cache'] = {
    setup() {
      createProject('resolution')
      cache = ts.createModuleResolutionCache(resolve('.'), (name: string) => name, options())
    },
    run() {
      ts.resolveModuleName('./b', resolve('typescript-resolution/a.ts'), options(), ts.sys, cache)
      ts.resolveModuleName('missing', resolve('typescript-resolution/a.ts'), options(), ts.sys, cache)
      cache.clear()
    },
  }
}
scenarios['sys-watch-file'] = {
  setup() {
    createProject('sys')
  },
  async run() {
    const path = resolve('typescript-sys/a.ts')
    const changed = Promise.withResolvers<void>()
    const file = ts.sys.watchFile(path, () => changed.resolve(), 50, { watchFile: ts.WatchFileKind.UseFsEvents })
    const folder = ts.sys.watchDirectory(resolve('typescript-sys'), silent, true)
    write(path, `${main}// ${++counter}`)
    await changed.promise
    file.close()
    folder.close()
  },
}

// The project service is what tsserver runs for editors.
const serverHost = () => ({
  ...createSystem(),
  setImmediate,
  clearImmediate,
  gc: undefined,
  trace: undefined,
  require: () => ({ module: undefined, error: { message: 'not available' } }),
})
const createProjectService = (host: any) =>
  new ts.server.ProjectService({
    host,
    logger: {
      close() {},
      hasLevel: () => false,
      loggingEnabled: () => false,
      perftrc() {},
      info() {},
      startGroup() {},
      endGroup() {},
      msg() {},
      getLogFileName: () => undefined,
    },
    cancellationToken: { isCancellationRequested: () => false, setRequest() {}, resetRequest() {} },
    useSingleInferredProject: false,
    useInferredProjectPerProjectRoot: false,
    typingsInstaller: ts.server.nullTypingsInstaller,
    session: undefined,
    canUseWatchEvents: false,
  })

const openFile = (service: any, path: string) => {
  service.openClientFile(path, undefined, ts.ScriptKind.TS)
  const project = service.getDefaultProjectForFile(path, true)
  project.getLanguageService().getSemanticDiagnostics(path)
}
const serverOperations: Record<string, (service: any, folder: string, host: any) => void> = {
  'open-close': (service, folder) => {
    openFile(service, join(folder, 'a.ts'))
    service.closeClientFile(join(folder, 'a.ts'))
  },
  'open-edit-close': (service, folder) => {
    const path = join(folder, 'a.ts')
    openFile(service, path)
    service.getScriptInfo(path).editContent(0, 0, `// ${++counter}\n`)
    service.getDefaultProjectForFile(path, true).getLanguageService().getSemanticDiagnostics(path)
    service.closeClientFile(path)
  },
  'open-other-project': (service, folder) => {
    openFile(service, join(folder, 'a.ts'))
    service.closeClientFile(join(folder, 'a.ts'))
    openFile(service, join(folder, '../typescript-server-other/a.ts'))
    service.closeClientFile(join(folder, '../typescript-server-other/a.ts'))
  },
  'open-inferred': (service) => {
    const path = resolve('typescript-loose/loose.ts')
    openFile(service, path)
    service.closeClientFile(path)
  },
  'external-project': (service, folder) => {
    const projectFileName = join(folder, 'external.csproj')
    service.openExternalProject({ projectFileName, rootFiles: [{ fileName: join(folder, 'b.ts') }], options: { noLib: true } })
    service.closeExternalProject(projectFileName)
  },
  'untitled-file': (service) => {
    const name = `untitled:Untitled-${++counter}`
    service.openClientFile(name, 'const x = 1', ts.ScriptKind.TS, '/')
    service.getDefaultProjectForFile(name, true).getLanguageService().getSemanticDiagnostics(name)
    service.closeClientFile(name)
  },
  'add-remove-disk-file': (service, folder, host) => {
    openFile(service, join(folder, 'a.ts'))
    const path = join(folder, `new-${++counter}.ts`)
    write(path, 'export const x = 1')
    host.notify(path, ts.FileWatcherEventKind.Created)
    openFile(service, path)
    service.closeClientFile(path)
    rmSync(path)
    host.notify(path, ts.FileWatcherEventKind.Deleted)
    service.closeClientFile(join(folder, 'a.ts'))
  },
}
for (const [name, run] of Object.entries(serverOperations)) {
  let service: any
  let host: any
  let folder: string
  scenarios[`server-${name}`] = {
    setup() {
      folder = createProject(`server-${name}`)
      createProject('server-other')
      write(resolve('typescript-loose/loose.ts'), 'export const x = 1')
      host = serverHost()
      service = createProjectService(host)
    },
    run: () => run(service, folder, host),
  }
}
