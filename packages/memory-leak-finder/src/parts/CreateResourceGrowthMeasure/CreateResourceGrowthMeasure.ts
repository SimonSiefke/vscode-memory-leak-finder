import { DevtoolsProtocolRuntime as Runtime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as Diagnostic from '../RuntimePerformanceDiagnostic/RuntimePerformanceDiagnostic.ts'
import type { Session } from '../Session/Session.ts'

type Counts = Record<string, number>
type Tracker = { snapshot(): Counts; dispose(): void }

// The browser scenario runner installs hooks before warmup, so a steady
// number of resources carried over from one cycle to the next is clean.
export const createResourceGrowthMeasure = (id: string, install: () => Tracker) => {
  const key = '__memoryLeakFinder_' + id
  const prepared = new WeakSet<Session>()
  const prepare = async (session: Session) => {
    if (prepared.has(session)) return
    await Diagnostic.start(session, key, install)
    prepared.add(session)
  }
  const releaseResources = (session: Session) => {
    prepared.delete(session)
    return Diagnostic.release(session, key)
  }
  const sample = (session: Session): Promise<Counts> =>
    Runtime.evaluate(session, {
      expression: `globalThis[${JSON.stringify(key)}].snapshot()`,
      returnByValue: true,
    })
  const start = async (session: Session) => {
    await prepare(session)
    try {
      return await sample(session)
    } catch (error) {
      await releaseResources(session)
      throw error
    }
  }
  const stop = async (session: Session): Promise<Counts> => {
    prepared.delete(session)
    const result = await Diagnostic.stop(session, key)
    if (result.available === false) throw new Error(result.reason)
    return result
  }
  const compare = (before: Counts, after: Counts) =>
    [...new Set([...Object.keys(before), ...Object.keys(after)])].map((name) => {
      const previous = before[name] ?? 0
      const current = after[name] ?? 0
      return { name, before: previous, after: current, delta: current - previous }
    })
  type Report = ReturnType<typeof compare>
  const isLeak = (report: Report) => report.some((row) => row.delta > 0)
  const summary = (report: Report) => report.map((row) => `${row.name}: ${row.before} → ${row.after} (delta ${row.delta})`).join('\n')
  return { prepare, start, stop, compare, isLeak, summary, releaseResources }
}
