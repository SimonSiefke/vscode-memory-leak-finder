import { VError } from '@lvce-editor/verror'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { URL } from 'node:url'
import * as CryptographyWorker from '../CryptographyWorker/CryptographyWorker.ts'
import * as GetMockFileName from '../GetMockFileName/GetMockFileName.ts'
import * as IsExpiredTokenErrorResponse from '../IsExpiredTokenErrorResponse/IsExpiredTokenErrorResponse.ts'
import * as PathPlaceholders from '../PathPlaceholders/PathPlaceholders.ts'
import * as ReplaceJwtTokensInValue from '../ReplaceJwtTokensInValue/ReplaceJwtTokensInValue.ts'
import * as RequestMockKey from '../RequestMockKey/RequestMockKey.ts'
import * as Root from '../Root/Root.ts'
import * as SanitizeMockData from '../SanitizeMockData/SanitizeMockData.ts'

const defaultRequestsRootDir = join(Root.root, '.vscode-requests')
const defaultMockRequestsRootDir = join(Root.root, '.vscode-mock-requests')
const PING_REQUEST_URL = 'https://api.individual.githubcopilot.com/_ping'
const PING_REQUEST_HOSTNAME = 'api.individual.githubcopilot.com'
const PING_REQUEST_PATHNAME = '/_ping'
const PING_REQUEST_METHOD = 'GET'
const PING_RESPONSE_BODY = 'OK'
const COPILOT_HOSTS = ['api.githubcopilot.com', 'api.individual.githubcopilot.com'] as const
const COPILOT_STATIC_ALIAS_PATHS = [
  'GET /models',
  'POST /chat/completions',
  'POST /responses',
  'POST /v1/messages',
  'POST /models/session',
  'POST /models/session/intent',
]

interface RecordedRequestFile {
  metadata: {
    responseType: string
    timestamp: number
  }
  request: {
    body?: unknown
    headers: Record<string, string | string[]>
    method: string
    url: string
  }
  response?: {
    statusCode: number
    statusMessage?: string
    headers: Record<string, string | string[]>
    body: any
    wasCompressed?: boolean
  }
}

interface RecordedRequest {
  body?: unknown
  headers: Record<string, string | string[]>
  method: string
  response?:
    | {
        statusCode: number
        statusMessage?: string
        headers: Record<string, string | string[]>
        body: any
        wasCompressed?: boolean
      }
    | undefined
  responseType?: string
  timestamp: number
  url: string
}

interface InvalidRequestResponsePair {
  readonly error: unknown
  readonly source: string
}

export interface ConvertRequestsToMocksOptions {
  readonly mockRequestsRootDir?: string
  readonly requestsRootDir?: string
}

const getUrlMethodKey = (method: string, url: string): string => {
  return `${method}:${url}`
}

const getHeaderValue = (headers: Record<string, string | string[]>, name: string): string | undefined => {
  const directValue = headers[name]
  if (typeof directValue === 'string') {
    return directValue
  }
  if (Array.isArray(directValue)) {
    return directValue[0]
  }

  const matchingEntry = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase())
  if (!matchingEntry) {
    return undefined
  }
  const [, value] = matchingEntry
  if (typeof value === 'string') {
    return value
  }
  return value[0]
}

const getCorrelationKey = (request: RecordedRequest): string => {
  const requestId = getHeaderValue(request.headers, 'x-request-id')
  if (requestId) {
    return `request-id:${requestId}`
  }

  const agentTaskId = getHeaderValue(request.headers, 'x-agent-task-id')
  if (agentTaskId) {
    return `agent-task-id:${agentTaskId}`
  }

  return getUrlMethodKey(request.method, request.url)
}

const createPingMockIfMissing = async (mockRequestsDir: string): Promise<void> => {
  const mockFileName = await GetMockFileName.getMockFileName(PING_REQUEST_HOSTNAME, PING_REQUEST_PATHNAME, PING_REQUEST_METHOD)
  const mockFilePath = join(mockRequestsDir, mockFileName)
  if (existsSync(mockFilePath)) {
    return
  }

  const mockData = {
    metadata: {
      responseType: 'text',
      timestamp: Date.now(),
    },
    request: {
      body: undefined,
      method: PING_REQUEST_METHOD,
      url: PING_REQUEST_URL,
    },
    response: {
      body: PING_RESPONSE_BODY,
      headers: { 'content-type': 'text/plain' },
      statusCode: 200,
      statusMessage: 'OK',
    },
  }

  await writeFile(mockFilePath, JSON.stringify(mockData, null, 2), 'utf8')
}

const getLeadingJsonValueEndIndex = (text: string): number => {
  if (text.length === 0 || text[0] !== '{') {
    return -1
  }

  let depth = 0
  let inString = false
  let escaped = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }

    if (char === '"') {
      inString = true
      continue
    }

    if (char === '{') {
      depth += 1
      continue
    }

    if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return index + 1
      }
    }
  }

  return -1
}

const parseRequestFileContent = (content: string): RecordedRequestFile | undefined => {
  const trimmed = content.trim()
  if (!trimmed) {
    return undefined
  }

  try {
    return JSON.parse(trimmed) as RecordedRequestFile
  } catch (error) {
    const endIndex = getLeadingJsonValueEndIndex(trimmed)
    if (endIndex === -1) {
      throw error
    }
    const leadingJson = trimmed.slice(0, endIndex)
    const trailing = trimmed.slice(endIndex).trim()
    if (trailing.length > 0) {
      console.warn(`Request file contains trailing data after first JSON value: ${trailing.length} chars`)
    }
    return JSON.parse(leadingJson) as RecordedRequestFile
  }
}

const getCopilotFallbackHosts = (hostname: string): readonly string[] => {
  if (hostname === 'api.individual.githubcopilot.com') {
    return ['api.individual.githubcopilot.com', 'api.githubcopilot.com']
  }
  if (hostname === 'api.githubcopilot.com') {
    return ['api.githubcopilot.com', 'api.individual.githubcopilot.com']
  }
  return [hostname]
}

const isCopilotStaticAliasTarget = (hostname: string, method: string, pathname: string): boolean => {
  return COPILOT_HOSTS.includes(hostname as (typeof COPILOT_HOSTS)[number]) && COPILOT_STATIC_ALIAS_PATHS.includes(`${method} ${pathname}`)
}

const getCopilotModelCatalogSize = (request: RecordedRequest): number | undefined => {
  if (request.method !== 'GET' || !request.response || typeof request.response.body !== 'object' || !request.response.body) {
    return undefined
  }

  const { hostname, pathname } = new URL(request.url)
  if (hostname !== 'api.individual.githubcopilot.com' || pathname !== '/models') {
    return undefined
  }

  const { data } = request.response.body as { data?: unknown }
  return Array.isArray(data) ? data.length : undefined
}

const shouldReplaceRecordedRequest = (existing: RecordedRequest | undefined, next: RecordedRequest): boolean => {
  if (!existing) {
    return true
  }

  const existingExpiredTokenError = IsExpiredTokenErrorResponse.isExpiredTokenErrorResponse(existing.response)
  const nextExpiredTokenError = IsExpiredTokenErrorResponse.isExpiredTokenErrorResponse(next.response)

  if (existingExpiredTokenError !== nextExpiredTokenError) {
    return !nextExpiredTokenError
  }

  const existingModelCatalogSize = getCopilotModelCatalogSize(existing)
  const nextModelCatalogSize = getCopilotModelCatalogSize(next)
  if (existingModelCatalogSize !== undefined && nextModelCatalogSize !== undefined && existingModelCatalogSize !== nextModelCatalogSize) {
    return nextModelCatalogSize > existingModelCatalogSize
  }

  return next.timestamp > existing.timestamp
}

const getRequestDirectories = async (
  requestsRootDir: string,
  mockRequestsRootDir: string,
): Promise<readonly { requestsDir: string; mockRequestsDir: string }[]> => {
  if (!existsSync(requestsRootDir)) {
    return []
  }
  const entries = await readdir(requestsRootDir, { withFileTypes: true })
  const requestDirectories = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      mockRequestsDir: join(mockRequestsRootDir, entry.name),
      requestsDir: join(requestsRootDir, entry.name),
    }))
  const hasRootJsonFiles = entries.some((entry) => entry.isFile() && entry.name.endsWith('.json'))
  if (hasRootJsonFiles) {
    return [{ mockRequestsDir: mockRequestsRootDir, requestsDir: requestsRootDir }, ...requestDirectories]
  }
  return requestDirectories
}

const convertRequestDirectoryToMocks = async (
  requestsDir: string,
  mockRequestsDir: string,
  invalidPairs: InvalidRequestResponsePair[],
): Promise<{ savedCount: number; skippedCount: number }> => {
  await mkdir(mockRequestsDir, { recursive: true })

  const files = (await readdir(requestsDir)).sort()
  const jsonFiles = files.filter((file) => file.endsWith('.json'))

  console.log(`Found ${jsonFiles.length} request files to process in ${requestsDir}`)

  const latestRequests = new Map<string, RecordedRequest>()
  const pendingRequestBodies = new Map<string, RecordedRequest[]>()
  const latestStaticCopilotMocks = new Map<string, { timestamp: number; request: RecordedRequest }>()

  for (const file of jsonFiles) {
    try {
      const filePath = join(requestsDir, file)
      const content = await readFile(filePath, 'utf8')
      const fileData = parseRequestFileContent(content)
      if (!fileData) {
        continue
      }

      const request: RecordedRequest = {
        body: fileData.request.body,
        headers: fileData.request.headers,
        method: fileData.request.method,
        response: fileData.response,
        responseType: fileData.metadata.responseType,
        timestamp: fileData.metadata.timestamp,
        url: fileData.request.url,
      }

      const hasResponse = request.response && request.response.statusCode !== undefined
      const hasRequestBody = request.body !== undefined
      const correlationKey = getCorrelationKey(request)

      if (hasRequestBody && !hasResponse) {
        const pendingBodies = pendingRequestBodies.get(correlationKey) || []
        pendingBodies.push(request)
        pendingRequestBodies.set(correlationKey, pendingBodies)
        continue
      }

      let mergedRequest = request
      if (hasResponse && !hasRequestBody) {
        const pendingBodies = pendingRequestBodies.get(correlationKey)
        const nearestPendingBody = pendingBodies?.pop()
        if (nearestPendingBody) {
          mergedRequest = {
            ...request,
            body: nearestPendingBody.body,
            headers: nearestPendingBody.headers,
          }
        }
        if (pendingBodies && pendingBodies.length > 0) {
          pendingRequestBodies.set(correlationKey, pendingBodies)
        } else {
          pendingRequestBodies.delete(correlationKey)
        }
      }

      const key = RequestMockKey.getRequestIdentityKey(mergedRequest.method, mergedRequest.url, mergedRequest.body)
      const existing = latestRequests.get(key)
      if (shouldReplaceRecordedRequest(existing, mergedRequest)) {
        latestRequests.set(key, mergedRequest)
      }

      let parsedUrlForFallback
      try {
        parsedUrlForFallback = new URL(mergedRequest.url)
      } catch {
        continue
      }
      const fallbackCandidateHost = parsedUrlForFallback.hostname
      const fallbackCandidatePath = parsedUrlForFallback.pathname
      if (isCopilotStaticAliasTarget(fallbackCandidateHost, mergedRequest.method, fallbackCandidatePath)) {
        for (const fallbackHost of getCopilotFallbackHosts(fallbackCandidateHost)) {
          const fallbackMockKey = `${fallbackHost}|${mergedRequest.method}|${fallbackCandidatePath}`
          const existingFallback = latestStaticCopilotMocks.get(fallbackMockKey)
          if (!existingFallback || shouldReplaceRecordedRequest(existingFallback.request, mergedRequest)) {
            latestStaticCopilotMocks.set(fallbackMockKey, {
              timestamp: mergedRequest.timestamp,
              request: {
                ...mergedRequest,
                url: mergedRequest.url.replace(fallbackCandidateHost, fallbackHost),
              },
            })
          }
        }
      }
    } catch (error) {
      invalidPairs.push({
        error,
        source: join(requestsDir, file),
      })
    }
  }

  console.log(`Found ${latestRequests.size} unique request/response pairs in ${requestsDir}`)

  let savedCount = 0
  let skippedCount = 0

  for (const request of latestRequests.values()) {
    try {
      if (!request.response || request.response.statusCode === undefined) {
        invalidPairs.push({
          error: new Error('No response data or missing statusCode'),
          source: `${request.method} ${request.url}`,
        })
        skippedCount++
        continue
      }

      let parsedUrl
      try {
        parsedUrl = new URL(request.url)
      } catch (error) {
        throw new VError(error, `Failed to parse ${request.url}`)
      }
      const { hostname, pathname } = parsedUrl

      const mockFileName = await GetMockFileName.getMockFileName(hostname, pathname, request.method, request.body)
      const mockFilePath = join(mockRequestsDir, mockFileName)

      const processedRequestBody = PathPlaceholders.replaceAbsolutePathsWithPlaceholdersInValue(request.body)
      const processedBody = PathPlaceholders.replaceAbsolutePathsWithPlaceholdersInValue(
        SanitizeMockData.sanitizeMockBody(await ReplaceJwtTokensInValue.replaceJwtTokensInValue(request.response.body)),
      )
      const processedHeaders = SanitizeMockData.sanitizeMockHeaders(request.response.headers || {})

      const mockData = {
        metadata: {
          responseType: request.responseType,
          timestamp: request.timestamp,
        },
        request: {
          body: processedRequestBody,
          method: request.method,
          url: request.url,
        },
        response: {
          body: processedBody,
          headers: processedHeaders,
          statusCode: request.response.statusCode,
          statusMessage: request.response.statusMessage,
          wasCompressed: request.response.wasCompressed,
        },
      }

      await writeFile(mockFilePath, JSON.stringify(mockData, null, 2), 'utf8')
      savedCount++
    } catch (error) {
      invalidPairs.push({
        error,
        source: `${request.method} ${request.url}`,
      })
      skippedCount++
    }
  }

  for (const { request } of latestStaticCopilotMocks.values()) {
    if (!request.response || request.response.statusCode === undefined) {
      skippedCount++
      continue
    }
    try {
      const parsedUrl = new URL(request.url)
      const { hostname, pathname } = parsedUrl
      const mockFileName = await GetMockFileName.getMockFileName(hostname, pathname, request.method)
      const mockFilePath = join(mockRequestsDir, mockFileName)

      const processedRequestBody = PathPlaceholders.replaceAbsolutePathsWithPlaceholdersInValue(request.body)
      const processedBody = PathPlaceholders.replaceAbsolutePathsWithPlaceholdersInValue(
        SanitizeMockData.sanitizeMockBody(await ReplaceJwtTokensInValue.replaceJwtTokensInValue(request.response.body)),
      )
      const processedHeaders = SanitizeMockData.sanitizeMockHeaders(request.response.headers || {})

      const mockData = {
        metadata: {
          responseType: request.responseType,
          timestamp: request.timestamp,
        },
        request: {
          body: processedRequestBody,
          method: request.method,
          url: request.url,
        },
        response: {
          body: processedBody,
          headers: processedHeaders,
          statusCode: request.response.statusCode,
          statusMessage: request.response.statusMessage,
          wasCompressed: request.response.wasCompressed,
        },
      }

      await writeFile(mockFilePath, JSON.stringify(mockData, null, 2), 'utf8')
      savedCount++
    } catch (error) {
      console.error(`Error converting static copilot mock for ${request.method} ${request.url}:`, error)
      skippedCount++
    }
  }

  await createPingMockIfMissing(mockRequestsDir)

  return {
    savedCount,
    skippedCount,
  }
}

const convertRequestsToMocks = async ({
  mockRequestsRootDir = defaultMockRequestsRootDir,
  requestsRootDir = defaultRequestsRootDir,
}: ConvertRequestsToMocksOptions): Promise<void> => {
  const invalidPairs: InvalidRequestResponsePair[] = []
  try {
    if (!existsSync(requestsRootDir)) {
      console.log(`Requests directory does not exist: ${requestsRootDir}`)
      console.log('No requests to convert.')
      return
    }

    let savedCount = 0
    let skippedCount = 0

    const requestDirectories = await getRequestDirectories(requestsRootDir, mockRequestsRootDir)
    if (requestDirectories.length === 0) {
      console.log(`Requests directory does not contain any test folders: ${requestsRootDir}`)
      console.log('No requests to convert.')
      return
    }

    for (const requestDirectory of requestDirectories) {
      const result = await convertRequestDirectoryToMocks(requestDirectory.requestsDir, requestDirectory.mockRequestsDir, invalidPairs)
      savedCount += result.savedCount
      skippedCount += result.skippedCount
    }

    console.log(`Successfully converted ${savedCount} requests to mocks`)
    if (skippedCount > 0) {
      console.log(`Skipped ${skippedCount} requests due to errors`)
    }
  } catch (error) {
    console.error('Error converting requests to mocks:', error)
    throw error
  } finally {
    console.log(`Found ${invalidPairs.length} invalid request/response pairs`)
  }
}

export const convertRequestsToMocksMain = async (options: ConvertRequestsToMocksOptions = {}): Promise<void> => {
  try {
    await convertRequestsToMocks(options)
  } finally {
    await CryptographyWorker.disposeCryptographyWorker()
  }
}
