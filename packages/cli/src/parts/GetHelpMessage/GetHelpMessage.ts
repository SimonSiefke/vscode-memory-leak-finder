import * as CliFlags from '../CliFlags/CliFlags.ts'

const getValueLabel = (flag: CliFlags.CliFlag): string => {
  if (flag.type === 'boolean') {
    return ''
  }
  const label = flag.type === 'integer' ? 'n' : flag.values?.join('|') || flag.placeholder || 'value'
  return flag.optional ? ` [${label}]` : ` <${label}>`
}

const groups: readonly CliFlags.CliFlagGroup[] = [
  ...CliFlags.cliFlagGroups,
  CliFlags.duplicateCodeFlagGroup,
  CliFlags.compareSnapshotsFlagGroup,
]

const maxLabelWidth = 34

const formatFlag = ([name, flag]: readonly [string, CliFlags.CliFlag]): string => {
  const label = `  ${name}${getValueLabel(flag)}`
  const separator = label.length > maxLabelWidth ? `\n${' '.repeat(maxLabelWidth + 2)}` : ' '.repeat(maxLabelWidth + 2 - label.length)
  return `${label}${separator}${flag.description}`
}

export const getHelpMessage = (): string => {
  const options = groups.map(({ flags, title }) => `${title}:\n${Object.entries(flags).map(formatFlag).join('\n')}`)
  return `Usage: node packages/cli/bin/test.js [options]
       node packages/cli/bin/test.js compare-snapshots <before> <after> [options]

Runs scenarios in VS Code and measures what they leave behind. Without options, all scenarios
in packages/e2e run once without measuring. VS Code is downloaded on first use.

Examples:
  node packages/cli/bin/test.js --only base
  node packages/cli/bin/test.js --only editor-open --measure named-function-count3 --runs 17
  node packages/cli/bin/test.js compare-snapshots before.heapsnapshot after.heapsnapshot

${options.join('\n\n')}

All measures: https://simonsiefke.github.io/vscode-memory-leak-finder/docs/measures/
`
}
