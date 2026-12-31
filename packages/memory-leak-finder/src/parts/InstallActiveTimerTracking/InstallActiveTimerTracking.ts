import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

const url = new URL('../../../../function-tracker/src/parts/ActiveTimerPreamble/ActiveTimerPreamble.ts', import.meta.url).href
const { activeTimerPreamble }: { readonly activeTimerPreamble: string } = await import(url)

/**
 * The VS Code workbench is instrumented before it starts. Other pages and processes are instrumented here, so only
 * timers that they create from now on are counted. Does nothing when the timers are tracked already.
 */
export const installActiveTimerTracking = async (session: Session): Promise<void> => {
  await DevtoolsProtocolRuntime.evaluate(session, {
    expression: `${activeTimerPreamble}\ntrue`,
    returnByValue: true,
  })
}
