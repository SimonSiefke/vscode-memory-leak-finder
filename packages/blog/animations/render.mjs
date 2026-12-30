// Renders the videos of the blog: node animations/render.mjs [seconds of a single test frame]
// It needs Google Chrome, and ffmpeg in the PATH or in FFMPEG_PATH.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { setTimeout } from 'node:timers/promises'

const fps = 30
const root = join(import.meta.dirname, '..', '..', '..')
const outDir = join(import.meta.dirname, '..', 'site', 'public')
const chromePath = process.env.CHROME_PATH || 'google-chrome'
const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg'
const testTime = process.argv[2]

const types = { '.html': 'text/html', '.js': 'text/javascript' }
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  try {
    let content
    if (pathname === '/cycles.js') {
      // The scene and the page use the same timing. Only the player needs Vue.
      const source = await readFile(join(import.meta.dirname, '../site/.vitepress/theme/figures/cycles.ts'), 'utf8')
      content = stripTypeScriptTypes(source).replace(/^import .*from 'vue'$/m, '')
    } else {
      content = await readFile(join(root, normalize(pathname)))
    }
    response.writeHead(200, { 'content-type': types[extname(pathname)] || 'application/octet-stream' }).end(content)
  } catch {
    response.writeHead(404).end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')

const profile = await mkdtemp(join(tmpdir(), 'blog-animation-'))
const chrome = spawn(
  chromePath,
  ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--enable-gpu', '--use-angle=gl', 'about:blank'],
  {
    stdio: ['ignore', 'ignore', 'pipe'],
  },
)

const openPage = async (port, url) => {
  const { webSocketDebuggerUrl } = await (
    await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
  ).json()
  const socket = new WebSocket(webSocketDebuggerUrl)
  await once(socket, 'open')
  const pending = new Map()
  let id = 0
  socket.addEventListener('message', ({ data }) => {
    const { error, id, result } = JSON.parse(data)
    pending.get(id)?.({ error, result })
    pending.delete(id)
  })
  return async (expression) => {
    const { error, result } = await new Promise((resolve) => {
      pending.set(++id, resolve)
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { awaitPromise: true, expression, returnByValue: true } }))
    })
    if (error || result.exceptionDetails) {
      throw new Error(JSON.stringify(error || result.exceptionDetails))
    }
    return result.result.value
  }
}

const renderTheme = async (port, theme) => {
  const evaluate = await openPage(port, `http://127.0.0.1:${server.address().port}/packages/blog/animations/retainers.html?theme=${theme}`)
  const deadline = Date.now() + 15_000
  // The first calls can fail because the page is still loading.
  while ((await evaluate('typeof globalThis.drawFrame').catch(() => '')) !== 'function') {
    if (Date.now() > deadline) {
      throw new Error('The scene did not load')
    }
    await setTimeout(50)
  }
  const frame = async (time) => Buffer.from((await evaluate(`drawFrame(${time})`)).split(',')[1], 'base64')
  if (testTime !== undefined) {
    await writeFile(join(tmpdir(), `retainers-${theme}.jpg`), await frame(Number(testTime)))
    return
  }
  const duration = await evaluate('videoDuration')
  const output = join(outDir, `retainers-${theme}.mp4`)
  const colors = [
    '-vf',
    'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
  ]
  // A keyframe in each second makes the slider respond at once.
  const encode = ['-c:v', 'libx264', '-crf', '25', '-preset', 'medium', '-g', '30', '-movflags', '+faststart']
  const ffmpeg = spawn(
    ffmpegPath,
    ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', `${fps}`, '-i', '-', ...colors, ...encode, output],
    {
      stdio: ['pipe', 'inherit', 'inherit'],
    },
  )
  for (let i = 0; i < Math.floor(duration * fps); i++) {
    if (!ffmpeg.stdin.write(await frame(i / fps))) {
      await once(ffmpeg.stdin, 'drain')
    }
  }
  ffmpeg.stdin.end()
  const [code] = await once(ffmpeg, 'close')
  if (code !== 0) {
    throw new Error(`ffmpeg failed with code ${code}`)
  }
  console.log(output)
}

try {
  let log = ''
  const port = await new Promise((resolve, reject) => {
    chrome.once('error', reject)
    chrome.stderr.on('data', (data) => {
      log += data
      const match = /ws:\/\/[^:]+:(\d+)/.exec(log)
      if (match) {
        resolve(match[1])
      }
    })
  })
  await Promise.all(['light', 'dark'].map((theme) => renderTheme(port, theme)))
} finally {
  server.close()
  chrome.kill()
  await once(chrome, 'close')
  await rm(profile, { force: true, recursive: true, maxRetries: 5 })
}
