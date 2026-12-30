import { get, type IncomingMessage } from 'node:http'
import type { Dynamic } from '../Types/Types.ts'
import waitForLocalhost from 'wait-for-localhost'
import * as ConfigureHttpAgentMaxListeners from '../ConfigureHttpAgentMaxListeners/ConfigureHttpAgentMaxListeners.ts'
import { VError } from '../VError/VError.ts'

// TODO find better solution if possible
ConfigureHttpAgentMaxListeners.configureHttpAgentMaxListeners()

export const getJson = async (port: number): Promise<Dynamic[]> => {
  try {
    await waitForLocalhost({
      path: '/json/list',
      port,
      signal: AbortSignal.timeout(30000),
      useGet: true,
    })
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      get(`http://127.0.0.1:${port}/json/list`, { agent: false, signal: AbortSignal.timeout(5000) }, resolve).once('error', reject)
    })
    response.setEncoding('utf8')
    let body = ''
    for await (const chunk of response) body += chunk
    if (response.statusCode !== 200) {
      throw new Error(`HTTP ${response.statusCode}: ${response.statusMessage}`)
    }
    const targets = JSON.parse(body)
    if (!Array.isArray(targets)) {
      throw new TypeError(`Expected array but got ${typeof targets}`)
    }
    return targets
  } catch (error) {
    if (error instanceof Error && error.message.includes('Timed out waiting for')) {
      throw new VError(
        error,
        `Debug port ${port} did not become available within 30 seconds. The utility process may not have started yet. Try triggering the utility process by using the relevant feature (e.g., open an extension for --inspect-extensions, or use terminal for --inspect-ptyhost)`,
      )
    }
    throw new VError(error, `Failed to get JSON from DevTools on port ${port}`)
  }
}
