import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import * as GetUserDataDir from '../GetUserDataDir/GetUserDataDir.ts'

export const removeVscodeBackups = async () => {
  const backupsPath = join(GetUserDataDir.getUserDataDir(), 'Backups')
  await rm(backupsPath, {
    force: true,
    // On Windows a VS Code process that is still shutting down can hold files open (EBUSY)
    maxRetries: 10,
    recursive: true,
    retryDelay: 200,
  })
}
