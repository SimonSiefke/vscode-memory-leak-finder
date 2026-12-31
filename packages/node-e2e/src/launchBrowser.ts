import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { basename, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { installPackages } from './installPackages.ts'
import { connect, stopChild } from './launch.ts'
import type { ScenarioRef } from './types.ts'

const candidates = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  String.raw`C:\Program Files\Google\Chrome\Application\chrome.exe`,
]

/** Returns the name of the bundle. Source maps are cached by URL and ports are used again, so the name depends on the content. */
const bundle = async (refs: readonly ScenarioRef[], packagesPath: string, outdir: string): Promise<string> => {
  const { importPackage } = await import(pathToFileURL(join(await installPackages({ esbuild: '0.28.2' }), 'importPackage.js')).href)
  const { build } = await importPackage('esbuild')
  const imports = refs[0].imports ?? Object.keys(refs[0].packages ?? {})
  // The entry is in the packages folder, so that esbuild resolves the packages from there.
  const contents = `import { createHost, loadScenarios } from ${JSON.stringify(join(import.meta.dirname, 'createHost.ts'))}
import * as module from ${JSON.stringify(refs[0].path)}
const packages = {${imports.map((name) => `${JSON.stringify(name)}: () => import(${JSON.stringify(name)})`).join(', ')}}
const errors = []
addEventListener('error', (event) => { if (!event.message?.includes('ResizeObserver loop')) errors.push(event.error ?? new Error(event.message)) })
addEventListener('unhandledrejection', (event) => errors.push(event.reason))
const refs = ${JSON.stringify(refs.map(({ key, name }) => ({ key, name })))}
globalThis.nodeE2E = createHost(navigator.userAgent.match(/Chrome\\/\\S+/)?.[0] ?? '', errors, loadScenarios(module, refs, (name) => packages[name]()))
`
  const { metafile } = await build({
    stdin: { contents, resolveDir: packagesPath, sourcefile: 'entry.js', loader: 'js' },
    outdir,
    entryNames: 'bundle-[hash]',
    metafile: true,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'esnext',
    sourcemap: 'linked',
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.css': 'empty', '.ttf': 'empty', '.woff': 'empty', '.woff2': 'empty', '.svg': 'dataurl', '.png': 'dataurl' },
  })
  return basename(Object.keys(metafile.outputs).find((path) => path.endsWith('.js'))!)
}

// Bundles the scenarios and runs them in a page of a separate headless Chrome.
export const launchBrowser = async (refs: readonly ScenarioRef[], cwd: string, packagesPath: string) => {
  const chromePath = candidates.find((path) => path && existsSync(path))
  if (!chromePath) throw new Error('Google Chrome was not found. Set CHROME_PATH.')
  const bundleName = await bundle(refs, packagesPath, cwd)
  const page = `<!doctype html><meta charset="utf-8"><title>e2e</title><body><div id="root"></div><script src="/${bundleName}"></script>`
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost')
    if (pathname === '/') {
      response.setHeader('Content-Type', 'text/html').end(page)
    } else if (pathname === `/${bundleName}` || pathname === `/${bundleName}.map`) {
      response.setHeader('Content-Type', 'text/javascript').end(await readFile(join(cwd, pathname)))
    } else {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const profile = join(cwd, 'profile')
  const child = spawn(
    chromePath,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-extensions',
      // Without this, Chrome can wait about 25 seconds for the Linux keyring. Other platforms ignore it.
      '--password-store=basic',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      ...(process.env.CHROME_WEBGPU_SWIFTSHADER === '1'
        ? ['--enable-unsafe-webgpu', '--use-vulkan=swiftshader', '--enable-features=Vulkan']
        : []),
      ...(process.env.CHROME_NO_SANDBOX ? ['--no-sandbox'] : []),
      `http://127.0.0.1:${port}/`,
    ],
    { cwd, stdio: ['ignore', 'ignore', 'pipe'] },
  )
  child.once('exit', () => server.close())
  let logs = ''
  child.stderr.on('data', (chunk: Buffer) => {
    logs = (logs + chunk.toString()).slice(-8000)
  })
  try {
    const deadline = Date.now() + 30_000
    let endpoint: string | undefined
    while (!endpoint) {
      if (Date.now() > deadline || child.exitCode !== null) throw new Error(`Chrome did not start.\n${logs}`)
      await delay(50)
      const debugPort = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0]
      if (!debugPort) continue
      const targets: any = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(
        (response) => response.json(),
        () => [],
      )
      endpoint = targets.find(
        (target: any) => target.type === 'page' && target.url.startsWith(`http://127.0.0.1:${port}`),
      )?.webSocketDebuggerUrl
    }
    return await connect(child, endpoint, () => logs)
  } catch (error) {
    await stopChild(child)
    server.close()
    throw error
  }
}
