import type { IncomingMessage } from 'node:http'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as CompressionWorker from '../CompressionWorker/CompressionWorker.ts'
import * as GetProxyPaths from '../GetProxyPaths/GetProxyPaths.ts'
import * as ParseRequestBody from '../ParseRequestBody/ParseRequestBody.ts'
import * as PathPlaceholders from '../PathPlaceholders/PathPlaceholders.ts'
import * as SanitizeFilename from '../SanitizeFilename/SanitizeFilename.ts'
import * as SaveImageData from '../SaveImageData/SaveImageData.ts'
import * as SaveSseData from '../SaveSseData/SaveSseData.ts'
import * as SaveZipData from '../SaveZipData/SaveZipData.ts'

export const saveRequest = async (
  req: IncomingMessage,
  statusCode: number,
  statusMessage: string | undefined,
  responseHeaders: Record<string, string | string[]>,
  responseData: Buffer,
  requestBody?: Buffer,
): Promise<void> => {
  try {
    const requestsDir = GetProxyPaths.getRequestsDir()
    await mkdir(requestsDir, { recursive: true })
    const timestamp = Date.now()
    const url = req.url || ''
    const filename = `${timestamp}_${process.hrtime.bigint()}_${SanitizeFilename.sanitizeFilename(url)}`
    let filepath = join(requestsDir, `${filename}.json`)
    let collisionCounter = 1
    while (existsSync(filepath)) {
      filepath = join(requestsDir, `${filename}_${collisionCounter}.json`)
      collisionCounter += 1
    }

    const contentEncoding = responseHeaders['content-encoding'] || responseHeaders['Content-Encoding']
    const contentType = responseHeaders['content-type'] || responseHeaders['Content-Type']
    const contentTypeLower = contentType ? (Array.isArray(contentType) ? contentType[0] : contentType).toLowerCase() : ''

    // Determine response type and process body accordingly
    let responseType: 'json' | 'zip' | 'binary' | 'text' | 'sse'
    let responseBodyData: string | object

    if (contentTypeLower.includes('application/zip')) {
      responseType = 'zip'
      const zipFilePath = await SaveZipData.saveZipData(responseData, url, timestamp)
      responseBodyData = `file-reference:${zipFilePath}`
    } else if (contentTypeLower.includes('text/event-stream')) {
      responseType = 'sse'
      const sseFilePath = await SaveSseData.saveSseData(responseData, url, timestamp)
      responseBodyData = `file-reference:${sseFilePath}`
    } else if (
      contentTypeLower.startsWith('image/') ||
      contentTypeLower.includes('application/octet-stream') ||
      contentTypeLower.includes('binary/octet-stream')
    ) {
      responseType = 'binary'
      // Decompress if needed before saving
      const compressionWorker = await CompressionWorker.getCompressionWorker()
      const result = await compressionWorker.invoke('Compression.decompressBody', responseData, contentEncoding)
      const decompressedBody = result.body

      // Convert decompressed body to Buffer
      let imageBuffer: Buffer
      if (decompressedBody instanceof Uint8Array) {
        imageBuffer = Buffer.from(decompressedBody)
      } else if (Array.isArray(decompressedBody)) {
        imageBuffer = Buffer.from(new Uint8Array(decompressedBody))
      } else if (typeof decompressedBody === 'object' && decompressedBody !== null) {
        // Handle case where Buffer was serialized as an object with numeric keys through IPC
        const keys = Object.keys(decompressedBody)
          .map((k) => Number.parseInt(k, 10))
          .filter((k) => !isNaN(k))
          .sort((a, b) => a - b)
        if (keys.length > 0 && keys[0] === 0 && keys.at(-1) === keys.length - 1) {
          const numbers = keys.map((k) => decompressedBody[k] as number)
          imageBuffer = Buffer.from(new Uint8Array(numbers))
        } else {
          imageBuffer = Buffer.from(String(decompressedBody))
        }
      } else {
        imageBuffer = Buffer.from(String(decompressedBody))
      }

      const imageFilePath = await SaveImageData.saveImageData(imageBuffer, url, timestamp, contentTypeLower)
      responseBodyData = `file-reference:${imageFilePath}`
    } else {
      const compressionWorker = await CompressionWorker.getCompressionWorker()
      const result = await compressionWorker.invoke('Compression.decompressBody', responseData, contentEncoding)
      const decompressedBody = result.body

      // Handle Uint8Array (which may be serialized as an array through IPC)
      let bodyString: string
      if (decompressedBody instanceof Uint8Array) {
        bodyString = new TextDecoder().decode(decompressedBody)
      } else if (Array.isArray(decompressedBody)) {
        // Handle case where Uint8Array was serialized as an array through IPC
        bodyString = new TextDecoder().decode(new Uint8Array(decompressedBody))
      } else if (typeof decompressedBody === 'object' && decompressedBody !== null) {
        // Handle case where Buffer was serialized as an object with numeric keys through IPC
        // Convert object like {"0": 123, "1": 10, ...} to Uint8Array
        const keys = Object.keys(decompressedBody)
          .map((k) => Number.parseInt(k, 10))
          .filter((k) => !isNaN(k))
          .sort((a, b) => a - b)
        if (keys.length > 0 && keys[0] === 0 && keys.at(-1) === keys.length - 1) {
          // Looks like a serialized Buffer/Uint8Array
          const numbers = keys.map((k) => decompressedBody[k] as number)
          bodyString = new TextDecoder().decode(new Uint8Array(numbers))
        } else {
          // Not a serialized buffer, treat as string
          bodyString = String(decompressedBody)
        }
      } else {
        bodyString = String(decompressedBody)
      }

      // Check if it's JSON
      if (contentTypeLower.includes('application/json') || contentTypeLower.includes('text/json')) {
        try {
          responseType = 'json'
          responseBodyData = JSON.parse(bodyString)
        } catch {
          // If parsing fails, treat as text
          responseType = 'text'
          responseBodyData = bodyString
        }
      } else {
        responseType = 'text'
        responseBodyData = bodyString
      }
    }

    const requestData = {
      metadata: {
        responseType,
        timestamp,
      },
      request: {
        body: PathPlaceholders.replaceAbsolutePathsWithPlaceholdersInValue(ParseRequestBody.parseRequestBody(req.headers, requestBody)),
        headers: req.headers,
        method: req.method,
        url: req.url,
      },
      response: {
        body: PathPlaceholders.replaceAbsolutePathsWithPlaceholdersInValue(responseBodyData),
        headers: responseHeaders,
        statusCode,
        statusMessage,
      },
    }

    await writeFile(filepath, JSON.stringify(requestData, null, 2), 'utf8')
    console.log(`[Proxy] Saved request to ${filepath}`)
  } catch (error) {
    // Ignore errors when saving requests
    console.error('[Proxy] Failed to save request:', error)
  }
}
