import { expect, jest, test } from '@jest/globals'

const readFile = jest.fn<(path: string) => Promise<string>>()
jest.unstable_mockModule('node:fs/promises', () => ({ readFile }))
const Measure = await import('../src/parts/MeasureLinuxAllocinfo/MeasureLinuxAllocinfo.ts')

const report = (rows: string, version = '2.0') => `allocinfo - version: ${version}\n#     <size>  <calls> <tag info>\n${rows}\n`
const snapshot = (rows: string) => ({ capturedAt: '', sites: Measure.parseAllocinfo(report(rows)) })
const site = 'fs/file.c:42 func:alloc_file'
const moduleSite = 'fs/file.c:42 [example] func:alloc_file'

test('captures both kernel formats and checks profiling before each read', async () => {
  readFile
    .mockResolvedValueOnce('1\n')
    .mockResolvedValueOnce(report(`   128   2 ${site}  `, '1.0'))
    .mockResolvedValueOnce('1\n')
    .mockResolvedValueOnce(report(`192 3 ${site} accurate:no extra:value`))
  const result = Measure.compare(await Measure.start(), await Measure.stop())
  expect(readFile.mock.calls.map(([path]) => path)).toEqual([
    '/proc/sys/vm/mem_profiling',
    '/proc/allocinfo',
    '/proc/sys/vm/mem_profiling',
    '/proc/allocinfo',
  ])
  expect(result.rows).toEqual([
    { location: site, beforeBytes: 128, afterBytes: 192, deltaBytes: 64, beforeCalls: 2, afterCalls: 3, deltaCalls: 1, accurate: false },
  ])
  expect(Measure.isLeak(result)).toBe(false)
})

test('combines duplicate tags, keeps modules separate and ranks changes without offsetting growth', () => {
  const before = snapshot(`32 1 ${site}\n32 1 ${site}\n90000 1 gone.c:2 func:gone`)
  const after = snapshot(`65600 3 ${site}\n20 1 ${moduleSite}\n0 0 zero.c:1 func:unused`)
  const result = Measure.compare(before, after)
  expect(result.rows.map((row) => [row.location, row.deltaBytes, row.deltaCalls])).toEqual([
    [site, 65536, 1],
    [moduleSite, 20, 1],
    ['gone.c:2 func:gone', -90000, -1],
  ])
  expect(Measure.isLeak(result)).toBe(true)
  expect(Measure.summary(result)).toContain(site)
  expect(Measure.compare(before, before).rows).toEqual([])
})

test('preserves signed byte counters and count-only changes', () => {
  const result = Measure.compare(snapshot(`-8 1 ${site} accurate:no`), snapshot(`-8 2 ${site}`))
  expect(result.rows[0]).toMatchObject({ deltaBytes: 0, deltaCalls: 1, accurate: false })
  expect(Measure.isLeak(result)).toBe(false)
})

test('disabled profiling and permission failures cannot give clean results', async () => {
  readFile.mockResolvedValueOnce('0')
  await expect(Measure.start()).rejects.toThrow('disabled')
  readFile.mockResolvedValueOnce('1').mockRejectedValueOnce(new Error('EACCES'))
  await expect(Measure.stop()).rejects.toThrow('EACCES')
})

test.each(['', report(''), report('1 2 bad'), report('bad', '3.0'), report(`9007199254740992 1 ${site}`), report(`1 -1 ${site}`)])(
  'rejects invalid snapshots: %s',
  (raw) => {
    expect(() => Measure.parseAllocinfo(raw)).toThrow()
  },
)
