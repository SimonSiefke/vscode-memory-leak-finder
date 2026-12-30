import type { FormattedPath } from '../FormatPath/FormatPath.ts'
import type { RunContext } from '../RunContext/RunContext.ts'
import * as GetPrettyError from '../GetPrettyError/GetPrettyError.ts'
import * as TestWorkerEventType from '../TestWorkerEventType/TestWorkerEventType.ts'
import * as Time from '../Time/Time.ts'

export const reportTestFailure = async (
  context: RunContext,
  { absolutePath, dirent, relativeDirname, relativePath }: FormattedPath,
  error: unknown,
  start: number,
  wasOriginallySkipped: boolean,
): Promise<void> => {
  const { counts, options } = context
  if (wasOriginallySkipped) {
    counts.skippedFailed++
  } else {
    counts.failed++
  }
  const prettyError = await GetPrettyError.getPrettyError(error, options.color, options.root)
  const duration = Time.now() - start
  await options.callback(
    TestWorkerEventType.TestFailed,
    absolutePath,
    relativeDirname,
    relativePath,
    dirent,
    prettyError,
    wasOriginallySkipped,
    duration,
  )
}
