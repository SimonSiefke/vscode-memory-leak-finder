import * as Path from '../Path/Path.ts'

export interface FormattedPath {
  readonly absolutePath: string
  readonly dirent: string
  readonly relativeDirname: string
  readonly relativePath: string
}

export const formatPath = (cwd: string, testsPath: string, dirent: string): FormattedPath => {
  const absolutePath = Path.join(testsPath, dirent)
  const relativePath = Path.relative(cwd, absolutePath)
  const relativeDirname = Path.dirname(relativePath)
  return {
    absolutePath,
    dirent,
    relativeDirname,
    relativePath,
  }
}
