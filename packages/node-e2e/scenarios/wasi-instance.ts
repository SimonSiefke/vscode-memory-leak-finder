import { WASI } from 'node:wasi'

export const runtimes = ['node', 'bun']

// (module (memory (export "memory") 1) (func (export "_start")))
const bytes = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 5, 3, 1, 0, 1, 7, 19, 2, 6, 109, 101, 109, 111, 114, 121, 2, 0, 6, 95, 115,
  116, 97, 114, 116, 0, 0, 10, 4, 1, 2, 0, 11,
])

export const run = async () => {
  const wasi = new WASI({ version: 'preview1', preopens: { '/': process.cwd() } })
  const { instance } = await (globalThis as any).WebAssembly.instantiate(bytes, wasi.getImportObject() as any)
  wasi.start(instance)
}
