import { existsSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { join } from 'node:path'
import type { Rpc } from '@lvce-editor/rpc'
import * as Assert from '../Assert/Assert.ts'
import * as VideoRecordingWorker from '../LaunchVideoRecordingWorker/LaunchVideoRecordingWorker.ts'
import * as Root from '../Root/Root.ts'

export const start = async (
  platform: string,
  arch: string,
  devtoolsWebsocketUrl: string,
  attachedToPageTimeout: number,
  idleTimeout: number,
  screencastQuality: number,
  compressVideo: boolean,
  webSocketCompression: boolean,
) => {
  Assert.string(devtoolsWebsocketUrl)
  const rpc = await VideoRecordingWorker.start(platform, arch)
  await rpc.invoke(
    'ConnectDevtools.connectDevtools',
    devtoolsWebsocketUrl,
    attachedToPageTimeout,
    idleTimeout,
    screencastQuality,
    webSocketCompression,
  )
  const outFile = join(Root.root, '.vscode-videos', 'video.webm')
  await rpc.invoke('VideoRecording.start', platform, outFile, compressVideo)
  return rpc
}

export const addChapter = (rpc: Rpc, name: string, time: number) => {
  return rpc.invoke('VideoRecording.addChapter', name, time)
}

export const finalize = async (rpc: Rpc, archiveName?: string): Promise<void> => {
  await rpc.invoke('VideoRecording.finalize')
  if (archiveName) {
    const directory = join(Root.root, '.vscode-videos')
    await rename(join(directory, 'video.webm'), join(directory, `video-${archiveName}.webm`))
    const chapterVideo = join(directory, 'out.webm')
    if (existsSync(chapterVideo)) {
      await rename(chapterVideo, join(directory, `out-${archiveName}.webm`))
    }
  }
}
