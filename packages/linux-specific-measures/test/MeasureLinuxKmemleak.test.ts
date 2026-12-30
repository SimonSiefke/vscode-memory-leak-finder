import { expect, jest, test } from '@jest/globals'

const readFile = jest.fn<() => Promise<string>>()
const writeFile = jest.fn<() => Promise<void>>()
const wait = jest.fn()
jest.unstable_mockModule('node:fs/promises', () => ({ readFile, writeFile }))
jest.unstable_mockModule('node:timers/promises', () => ({ setTimeout: wait }))
const Measure = await import('../src/parts/MeasureLinuxKmemleak/MeasureLinuxKmemleak.ts')

const report = `unreferenced object 0xffff123456789abc (size 64):
  comm "test worker", pid 17, jiffies 18446744072000000000
  hex dump (first 32 bytes):
    01 02 03 04
  backtrace (crc 8ac9):
    [<ffffffff12340123>] alloc_test+0x1/0x20 [example]
    create_file+0x2/0x40
`
const snapshot = (raw: string) => ({ capturedAt: '', objects: Measure.parseKmemleak(raw) })

test('scans before both snapshots without clearing earlier reports', async () => {
  readFile.mockResolvedValueOnce(report).mockResolvedValueOnce(report + report.replace('789abc', '700000'))
  const result = Measure.compare(await Measure.start(), await Measure.stop())
  expect(writeFile.mock.calls).toEqual(Array(4).fill(['/sys/kernel/debug/kmemleak', 'scan', { flag: 'r+' }]))
  expect(wait.mock.calls).toEqual([[5100], [5100]])
  expect(readFile.mock.invocationCallOrder[0]).toBeGreaterThan(writeFile.mock.invocationCallOrder[1])
  expect(readFile.mock.invocationCallOrder[1]).toBeGreaterThan(writeFile.mock.invocationCallOrder[3])
  expect(result).toMatchObject({ beforeCount: 1, afterCount: 2, newBytes: 64 })
  expect(Measure.isLeak(result)).toBe(true)
  expect(Measure.summary(result)).toContain('1 newly reported')
  expect(result.rows).toHaveLength(1)
  expect(result.rows[0]).toMatchObject({
    bytes: 64,
    comm: 'test worker',
    pid: 17,
    stack: ['alloc_test+0x1/0x20 [example]', 'create_file+0x2/0x40'],
  })
  expect(JSON.stringify(result)).not.toMatch(/ffff|01 02 03 04/)
})

test('ignores changes to age and CRC but detects reuse of an address even when counts stay flat', () => {
  const before = snapshot(report)
  const older = report.replace(' (crc 8ac9)', '').replace('00000000\n', '00000000 (age 6.123s)\n')
  expect(Measure.isLeak(Measure.compare(before, snapshot(older)))).toBe(false)
  const reused = snapshot(report.replace('00000000\n', '00000001\n'))
  expect(Measure.compare(before, reused).newBytes).toBe(64)
  expect(Measure.isLeak(Measure.compare(before, snapshot('')))).toBe(false)
})

test.each(['phys', 'percpu'])('distinguishes %s objects and redacts unsymbolized frames', (kind) => {
  const updated = report.replace('object ', `object (${kind}) `).replace('create_file+0x2/0x40', '0xffffffff11111111')
  const result = Measure.compare(snapshot(report), snapshot(updated))
  expect(result.rows[0].kind).toBe(kind)
  expect(result.rows[0].stack[1]).toBe('<unknown>')
})

test('fails on unavailable scans or unreadable results', async () => {
  writeFile.mockRejectedValueOnce(new Error('EINVAL'))
  await expect(Measure.start()).rejects.toThrow('EINVAL')
  readFile.mockRejectedValueOnce(new Error('EACCES'))
  await expect(Measure.stop()).rejects.toThrow('EACCES')
})

test.each(['unexpected text', report.split('  backtrace')[0], report.replace('size 64', 'size invalid'), report + 'bad record'])(
  'rejects malformed or partial reports %#',
  (raw) => {
    expect(() => Measure.parseKmemleak(raw)).toThrow()
  },
)
