import v8 from 'node:v8'

export const runtimes = ['node', 'bun']

export const run = () => {
  const value = { map: new Map([[1, new Date()]]), error: new Error('a'), buffer: new Uint8Array(10) }
  structuredClone(value)
  v8.deserialize(v8.serialize(value))
  const buffer = new ArrayBuffer(10)
  structuredClone(buffer, { transfer: [buffer] })
}
