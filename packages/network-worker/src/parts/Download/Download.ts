import { VError } from '@lvce-editor/verror'
import got from 'got'
import { createWriteStream } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { pipeline } from 'node:stream/promises'

export const download = async (name: string, downloadUrl: string, outFile: string): Promise<void> => {
  try {
    await mkdir(dirname(outFile), { recursive: true })
    await pipeline(got.stream(downloadUrl), createWriteStream(outFile))
  } catch (error) {
    // The write stream creates the file before the response arrives, so a
    // failed request (such as a 404) would otherwise leave an empty or partial
    // file behind that later runs mistake for a finished download.
    await rm(outFile, { force: true })
    throw new VError(error, `Failed to download ${name}`)
  }
}
