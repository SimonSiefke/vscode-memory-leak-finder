import { test, expect } from '@jest/globals'

test('DebuggerCreateIpcConnection - should throw error for invalid URL', async () => {
  const { createConnection } = await import('../src/parts/DebuggerCreateIpcConnection/DebuggerCreateIpcConnection.ts')

  await expect(createConnection(123 as any, false)).rejects.toThrow()
  await expect(createConnection(null as any, false)).rejects.toThrow()
  await expect(createConnection(undefined as any, false)).rejects.toThrow()
})
