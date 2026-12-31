export interface GrowingFunction {
  readonly count: number
  readonly delta: number
  readonly name: string
  readonly originalLocation?: string
  readonly sourceLocation?: string
}

const maxRows = 30

export const formatSnapshotComparison = (rows: readonly GrowingFunction[], minGrowth: number): string => {
  if (rows.length === 0) {
    return `No function or class instance count grew by ${minGrowth} or more.\n`
  }
  const cells = rows
    .slice(0, maxRows)
    .map((row) => [`+${row.delta}`, `${row.count}`, row.name, row.originalLocation || row.sourceLocation || ''])
  const table = [['Growth', 'Count', 'Name', 'Location'], ...cells]
  const widths = [0, 1, 2].map((column) => Math.max(...table.map((row) => row[column].length)))
  const lines = table.map(([growth, count, name, location]) =>
    `${growth.padStart(widths[0])}  ${count.padStart(widths[1])}  ${name.padEnd(widths[2])}  ${location}`.trimEnd(),
  )
  const hidden = rows.length - cells.length
  return [...lines, ...(hidden > 0 ? [`... and ${hidden} more. Use --output to write all of them to a file.`] : []), ''].join('\n')
}
