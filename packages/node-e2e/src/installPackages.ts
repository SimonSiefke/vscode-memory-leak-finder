import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

export type Packages = Readonly<Record<string, string>>

const cachePath = resolve(import.meta.dirname, '../../../.vscode-npm-e2e-packages')
const pending = new Map<string, Promise<string>>()

/** Overrides replace the version of a direct dependency, or of a nested one everywhere in the tree. */
export const getManifest = (packages: Packages, overrides: Packages = {}) => {
  const dependencies: Record<string, string> = { ...packages }
  const nested: Record<string, string> = {}
  for (const [name, spec] of Object.entries(overrides)) {
    if (Object.hasOwn(dependencies, name)) dependencies[name] = spec
    // npm requires the override of a direct dependency to use the same spec.
    nested[name] = spec
  }
  return { name: 'npm-e2e-packages', private: true, type: 'module', dependencies, overrides: nested }
}

const install = async (manifest: string, target: string): Promise<string> => {
  if (existsSync(target)) return target
  await mkdir(cachePath, { recursive: true })
  const temporary = await mkdtemp(join(cachePath, 'installing-'))
  try {
    await writeFile(join(temporary, 'package.json'), manifest)
    // import() resolves packages relative to the file that calls it.
    await writeFile(join(temporary, 'importPackage.js'), 'export const importPackage = (name) => import(name)\n')
    const args = ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--no-package-lock', '--loglevel=error']
    await promisify(execFile)(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
      cwd: temporary,
      shell: process.platform === 'win32',
      maxBuffer: 2 ** 26,
    })
    await rename(temporary, target).catch((error) => {
      // Another runner finished the same installation first.
      if (!existsSync(target)) throw error
    })
    return target
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

/** Installs packages outside of the workspace, once per set of versions, and returns the folder. */
export const installPackages = (packages: Packages, overrides?: Packages): Promise<string> => {
  const manifest = JSON.stringify(getManifest(packages, overrides), null, 2) + '\n'
  const target = join(cachePath, createHash('sha256').update(manifest).digest('hex').slice(0, 16))
  let promise = pending.get(target)
  if (!promise) {
    promise = install(manifest, target)
    pending.set(target, promise)
  }
  return promise
}
