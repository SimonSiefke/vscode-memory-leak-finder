import type { CliFlag, CliFlags } from '../CliFlags/CliFlags.ts'
import { CliArgumentError } from '../CliArgumentError/CliArgumentError.ts'

const getEditDistance = (a: string, b: string): number => {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current.push(Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost))
    }
    previous = current
  }
  return previous[b.length]
}

const getSuggestion = (name: string, flags: CliFlags): string => {
  let best = ''
  let bestDistance = Infinity
  for (const candidate of Object.keys(flags)) {
    const distance = getEditDistance(name, candidate)
    if (distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }
  return bestDistance <= Math.max(2, Math.floor(name.length / 4)) ? ` Did you mean ${best}?` : ''
}

const validateValue = (name: string, value: string, flag: CliFlag): void => {
  if (flag.type === 'string' && flag.values && !flag.values.includes(value)) {
    throw new CliArgumentError(`${name} must be one of ${flag.values.join(', ')}, but got ${JSON.stringify(value)}`)
  }
  if (flag.type === 'integer') {
    const { max = Number.MAX_SAFE_INTEGER, min } = flag
    const parsed = Number(value)
    if (!/^\d+$/.test(value) || parsed < min || parsed > max) {
      const range = flag.max === undefined ? `of at least ${min}` : `between ${min} and ${max}`
      throw new CliArgumentError(`${name} must be an integer ${range}, but got ${JSON.stringify(value)}`)
    }
  }
}

/**
 * Rejects everything the command line parser would otherwise ignore or guess, and
 * rewrites `--flag=value` to `--flag value` so that both forms mean the same.
 */
export const normalizeArgv = (argv: readonly string[], flags: CliFlags): readonly string[] => {
  const normalized: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i]
    const equalsIndex = argument.startsWith('-') ? argument.indexOf('=') : -1
    const name = equalsIndex === -1 ? argument : argument.slice(0, equalsIndex)
    const flag = Object.hasOwn(flags, name) ? flags[name] : undefined
    if (!flag) {
      const kind = name.startsWith('-') ? 'Unknown option' : 'Unexpected argument'
      throw new CliArgumentError(`${kind} ${name || JSON.stringify(name)}.${getSuggestion(name, flags)}`)
    }
    normalized.push(name)
    if (flag.type === 'boolean') {
      if (equalsIndex !== -1) {
        throw new CliArgumentError(`${name} does not take a value`)
      }
      continue
    }
    let value: string | undefined
    if (equalsIndex !== -1) {
      value = argument.slice(equalsIndex + 1)
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      value = argv[++i]
    }
    if (value === undefined) {
      if (flag.optional) {
        continue
      }
      throw new CliArgumentError(`${name} requires a value`)
    }
    validateValue(name, value, flag)
    normalized.push(value)
  }
  return normalized
}
