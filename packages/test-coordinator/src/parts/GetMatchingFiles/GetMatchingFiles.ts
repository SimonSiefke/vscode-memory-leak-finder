import * as MatchesFilterValue from '../MatchesFilterValue/MatchesFilterValue.ts'

export const getMatchingFiles = (dirents: readonly string[], filterValue: string): string[] => {
  const matchingFiles: string[] = []
  for (const dirent of dirents) {
    if (MatchesFilterValue.matchesFilterValue(dirent, filterValue)) {
      matchingFiles.push(dirent)
    }
  }
  return matchingFiles
}
