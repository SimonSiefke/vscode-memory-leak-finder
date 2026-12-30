import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import * as FormatPath from '../FormatPath/FormatPath.ts'

export const formatPaths = (cwd: string, testsPath: string, dirents: readonly string[]): FormattedPath[] => {
  const formattedPaths: FormattedPath[] = Array.from(dirents, (dirent) => FormatPath.formatPath(cwd, testsPath, dirent))
  return formattedPaths
}
