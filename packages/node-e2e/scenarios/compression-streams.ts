export const runtimes = ['node', 'bun']

export const run = async () => {
  const compressed = new Blob(['hello'.repeat(1000)]).stream().pipeThrough(new CompressionStream('gzip'))
  await new Response(compressed.pipeThrough(new DecompressionStream('gzip'))).text()
  const canceled = new Blob(['hello'.repeat(1000)]).stream().pipeThrough(new CompressionStream('deflate'))
  await canceled.cancel()
}
