export const runtimes = ['node', 'bun']

// Positive control: leaks one function per cycle on purpose.
const retained: unknown[] = []

export const run = () => {
  retained.push(function nodeE2ERetainedFunction() {})
}
