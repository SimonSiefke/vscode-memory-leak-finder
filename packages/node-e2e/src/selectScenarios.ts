// Matches scenario names against comma-separated regular expressions. Controls are only selected by exact name.
export const selectScenarios = (names: readonly string[], only: string | undefined): readonly string[] => {
  const available = names.filter((name) => !name.startsWith('control-'))
  // Package scenarios install npm packages, so they have to be selected.
  if (!only) return available.filter((name) => !name.startsWith('npm-'))
  const patterns = only.split(',').map((pattern) => pattern.trim())
  const selected = names.filter((name) =>
    patterns.some((pattern) => name === pattern || (available.includes(name) && new RegExp(pattern).test(name))),
  )
  if (!selected.length) throw new Error(`No scenario matches ${only}. Available: ${names.join(', ')}`)
  return selected
}

// Splits scenarios into groups of related ones. Scenarios of one file never share a group with another file.
export const groupScenarios = <T extends { readonly path: string }>(refs: readonly T[], size: number): readonly (readonly T[])[] => {
  const groups: T[][] = []
  for (const ref of refs) {
    const last = groups.at(-1)
    if (last && last.length < size && last[0].path === ref.path) last.push(ref)
    else groups.push([ref])
  }
  return groups
}
