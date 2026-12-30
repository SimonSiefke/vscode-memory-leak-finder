export { getInstructionCountData as getData } from '../GetInstructionCountData/GetInstructionCountData.ts'

export const name = 'instruction-count'
export const multiple = true
export const createChart = () => ({
  fontSize: 12,
  marginLeft: 380,
  marginRight: 120,
  type: 'bar-chart',
  // Fits the report column, so the largest value's label is visible without horizontal scrolling.
  width: 1120,
  x: 'value',
  xLabel: 'User-space instructions per scenario',
  // One test can run billions more instructions than the rest; a linear scale flattens every other bar.
  xScale: 'log',
  y: 'name',
  yLabel: 'Test',
})
