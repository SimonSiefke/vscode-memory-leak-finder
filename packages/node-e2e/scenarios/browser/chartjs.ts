export const packages = { 'chart.js': '4.6.3' }
export const imports = ['chart.js/auto']
let Chart: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  Chart = (await importPackage('chart.js/auto')).Chart
}
export const scenarios = {
  'line-destroy': {
    run: () => {
      const canvas = document.body.appendChild(document.createElement('canvas'))
      new Chart(canvas, {
        type: 'line',
        data: { labels: ['a', 'b'], datasets: [{ data: [1, 2] }] },
        options: { animation: false },
      }).destroy()
      canvas.remove()
    },
  },
  'line-no-destroy': {
    run: () => {
      const canvas = document.body.appendChild(document.createElement('canvas'))
      new Chart(canvas, { type: 'line', data: { labels: ['a', 'b'], datasets: [{ data: [1, 2] }] }, options: { animation: false } })
      canvas.remove()
    },
  },
}
