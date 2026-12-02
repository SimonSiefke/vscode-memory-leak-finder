import { addRowHighlights } from '../AddRowHighlights/AddRowHighlights.ts'
import { fixHtmlNamespace } from '../FixXmlNamespace/FixXmlNamespace.ts'
import { getCommonBarChartOptions } from '../GetCommonBarChartOptions/GetCommonBarChartOptions.ts'
import * as Plot from '../Plot/Plot.ts'

const LogAxisHeight = 40

const compactUnits: readonly [number, string][] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
]

export const formatCompact = (value: number): string => {
  for (const [size, suffix] of compactUnits) {
    if (Math.abs(value) >= size) {
      return `${Number((value / size).toPrecision(3))}${suffix}`
    }
  }
  return `${value}`
}

// A log scale keeps every bar readable when one value is orders of magnitude larger than the
// rest. Log bars can't start at zero, so they start at the power of ten below the smallest value,
// and the axis is shown because bar length alone no longer reads as a ratio.
const getLogScaleOptions = (orderedData: readonly any[]) => {
  const positive = orderedData.map((item: any) => item.value).filter((value: unknown) => typeof value === 'number' && value > 0)
  if (positive.length === 0) {
    return undefined
  }
  const floor = 10 ** Math.floor(Math.log10(Math.min(...positive)))
  const ceiling = 10 ** Math.ceil(Math.log10(Math.max(...positive)))
  const ticks: number[] = []
  for (let tick = floor; tick <= ceiling; tick *= 10) {
    ticks.push(tick)
  }
  return { ceiling, floor, ticks }
}

export const createBarChart = (data: any, options: any): string => {
  const orderedData = [...data].sort((a: any, b: any) => (b.value || 0) - (a.value || 0))
  const dataCount = orderedData.length
  const chartOptions = getCommonBarChartOptions(dataCount, options)
  const logScale = options.xScale === 'log' ? getLogScaleOptions(orderedData) : undefined
  const barData = logScale ? orderedData.filter((item: any) => item.value > 0) : orderedData
  const marginTop = logScale ? chartOptions.marginTop + LogAxisHeight : chartOptions.marginTop
  const height = logScale ? chartOptions.height + LogAxisHeight : chartOptions.height

  const baseHtml = Plot.plot({
    height,
    marginBottom: chartOptions.marginBottom,
    marginLeft: chartOptions.marginLeft,
    marginRight: chartOptions.marginRight,
    marginTop,
    marks: [
      Plot.rectX(barData, {
        fill: 'black',
        fillOpacity: 0.75,
        inset: 0,
        rx1: 2,
        rx2: 2,
        strokeWidth: 2,
        title: 'title',
        ...(logScale ? { x1: logScale.floor, x2: 'value' } : { x: 'value' }),
        y: 'name',
      }),

      Plot.text(orderedData, {
        dx: 3,
        fontSize: chartOptions.fontSize,
        stroke: 'black',
        strokeWidth: 0.5,
        text: 'value',
        textAnchor: 'start',
        // Values a log scale can't place (zero) are still labelled, at the start of the axis.
        x: logScale ? (item: any) => (item.value > 0 ? item.value : logScale.floor) : 'value',
        y: 'name',
      }),
    ],
    style: 'overflow: visible; background:white',
    width: chartOptions.width,
    x: logScale
      ? {
          axis: 'top',
          domain: [logScale.floor, logScale.ceiling],
          grid: true,
          label: options.xLabel ? `${options.xLabel} (log scale) →` : 'Log scale →',
          tickFormat: formatCompact,
          ticks: logScale.ticks,
          type: 'log',
        }
      : { axis: null, ...(orderedData.every((item: any) => item.value === 0) ? { domain: [0, 1] } : {}) },
    y: { domain: orderedData.map((item: any) => item.name), label: null },
  }).outerHTML

  const finalHtml = fixHtmlNamespace(baseHtml)
  // Rows follow the y domain, which still lists every item, including any without a log-scale bar.
  return addRowHighlights(finalHtml, orderedData, { ...chartOptions, height, marginTop }, options)
}
