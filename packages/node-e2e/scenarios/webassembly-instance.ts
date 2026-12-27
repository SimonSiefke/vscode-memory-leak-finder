export const runtimes = ['node', 'bun']

// (module (import "e" "f" (func)) (func (export "g") call 0))
export const bytes = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 2, 7, 1, 1, 101, 1, 102, 0, 0, 3, 2, 1, 0, 7, 5, 1, 1, 103, 0, 1, 10, 6, 1, 4, 0, 16, 0,
  11,
])

export const run = async () => {
  const { instance } = await (globalThis as any).WebAssembly.instantiate(bytes, { e: { f() {} } })
  ;(instance.exports.g as () => void)()
}
